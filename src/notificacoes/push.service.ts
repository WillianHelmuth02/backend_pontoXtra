import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

type Entrega = {
  id: string;
  notificacao_id: string;
  dispositivo_id: string;
  ticket_id: string | null;
  tentativas: number;
};
type Destino = {
  usuario_id: string;
  expo_push_token: string;
  titulo: string;
  mensagem: string;
  jornada_id: string;
  tipo: string;
  status: string;
};
type Resposta = { status?: string; id?: string; details?: { error?: string } };
export function avisoAtual(tipo: string, status: string) {
  const pendencias: Record<string, string> = {
    CONFERENCIA_PENDENTE: 'AGUARDANDO_CONFERENCIA',
    PAGAMENTO_PENDENTE: 'AGUARDANDO_AUTORIZACAO',
    REALIZACAO_PENDENTE: 'AGUARDANDO_AUTORIZACAO_REALIZACAO',
  };
  return !pendencias[tipo] || pendencias[tipo] === status;
}

@Injectable()
export class PushService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private executando = false;
  private readonly logger = new Logger(PushService.name);
  constructor(@InjectDataSource() private readonly banco: DataSource) {}
  onModuleInit() {
    if (process.env.PUSH_NOTIFICATIONS_ENABLED !== 'true') return;
    this.timer = setInterval(() => {
      void this.processar().catch(() =>
        this.logger.warn(
          'Falha ao processar fila push; nova tentativa no próximo ciclo.',
        ),
      );
    }, 15000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async processar() {
    if (this.executando) return;
    this.executando = true;
    try {
      // Uma entrega por ciclo. Lease permite recuperação após reinício e múltiplos processos.
      const entrega = await this.banco.transaction(async (manager) => {
        const rows: Entrega[] = await manager.query(
          `SELECT id,notificacao_id,dispositivo_id,ticket_id,tentativas FROM entregas_push WHERE estado IN ('PENDENTE','ENVIANDO','AGUARDANDO_RECIBO') AND proxima_em<=CURRENT_TIMESTAMP ORDER BY proxima_em,id LIMIT 1 FOR UPDATE SKIP LOCKED`,
        );
        if (!rows.length) return null;
        await manager.query(
          `UPDATE entregas_push SET estado='ENVIANDO',proxima_em=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 2 MINUTE) WHERE id=?`,
          [rows[0].id],
        );
        return rows[0];
      });
      if (!entrega) return;
      try {
        const rows: Destino[] = await this.banco.query(
          `SELECT n.usuario_id,n.titulo,n.mensagem,n.jornada_id,n.tipo,d.expo_push_token,j.status
          FROM notificacoes n JOIN dispositivos_notificacao d ON d.id=? AND d.usuario_id=n.usuario_id AND d.ativo=1
          JOIN usuarios u ON u.id=n.usuario_id AND u.ativo=1 JOIN jornadas j ON j.id=n.jornada_id AND j.excluida_em IS NULL
          WHERE n.id=?`,
          [entrega.dispositivo_id, entrega.notificacao_id],
        );
        const destino = rows[0];
        if (!destino || !avisoAtual(destino.tipo, destino.status)) {
          await this.finalizar(entrega.id, 'DESCARTADO');
          return;
        }
        if (entrega.ticket_id) {
          const retorno = (await this.enviar('getReceipts', {
            ids: [entrega.ticket_id],
          })) as { data?: Record<string, Resposta> };
          const recibo = retorno.data?.[entrega.ticket_id];
          if (!recibo) {
            if (entrega.tentativas >= 24)
              await this.finalizar(entrega.id, 'FALHOU', 'RECIBO_EXPIRADO');
            else
              await this.banco.query(
                `UPDATE entregas_push SET estado='AGUARDANDO_RECIBO',tentativas=tentativas+1,proxima_em=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 HOUR) WHERE id=?`,
                [entrega.id],
              );
            return;
          }
          if (recibo.status !== 'ok')
            await this.erroProvedor(entrega, destino, recibo.details?.error);
          else await this.finalizar(entrega.id, 'CONFIRMADO');
        } else {
          const retorno = (await this.enviar('send', {
            to: destino.expo_push_token,
            title: destino.titulo,
            body: destino.mensagem,
            sound: 'default',
            channelId: 'aprovacoes',
            ttl: 3600,
            data: {
              usuarioId: destino.usuario_id,
              jornadaId: destino.jornada_id,
              notificacaoId: entrega.notificacao_id,
            },
          })) as { data?: Resposta };
          if (retorno.data?.status === 'ok' && retorno.data.id)
            await this.banco.query(
              `UPDATE entregas_push SET estado='AGUARDANDO_RECIBO',ticket_id=?,tentativas=0,proxima_em=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 15 MINUTE) WHERE id=?`,
              [retorno.data.id, entrega.id],
            );
          else if (retorno.data?.status === 'error')
            await this.erroProvedor(
              entrega,
              destino,
              retorno.data.details?.error,
            );
          else throw new Error('RESPOSTA_INVALIDA');
        }
      } catch {
        if (entrega.tentativas >= 2)
          await this.finalizar(entrega.id, 'FALHOU', 'ENVIO_INDISPONIVEL');
        else
          await this.banco.query(
            `UPDATE entregas_push SET estado=?,tentativas=tentativas+1,erro='ENVIO_INDISPONIVEL',proxima_em=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL ? SECOND) WHERE id=?`,
            [
              entrega.ticket_id ? 'AGUARDANDO_RECIBO' : 'PENDENTE',
              60 * 2 ** entrega.tentativas,
              entrega.id,
            ],
          );
      }
    } finally {
      this.executando = false;
    }
  }

  private async enviar(
    endpoint: 'send' | 'getReceipts',
    body: object,
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (process.env.EXPO_PUSH_ACCESS_TOKEN)
      headers.Authorization = `Bearer ${process.env.EXPO_PUSH_ACCESS_TOKEN}`;
    const response = await fetch(
      `https://exp.host/--/api/v2/push/${endpoint}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) throw new Error('PROVEDOR_INDISPONIVEL');
    return response.json();
  }
  private finalizar(id: string, estado: string, erro: string | null = null) {
    return this.banco.query(
      'UPDATE entregas_push SET estado=?,erro=? WHERE id=?',
      [estado, erro, id],
    );
  }
  private async erroProvedor(
    entrega: Entrega,
    destino: Destino,
    codigo?: string,
  ) {
    if (codigo === 'DeviceNotRegistered')
      await this.banco.query(
        'UPDATE dispositivos_notificacao SET ativo=0 WHERE id=? AND usuario_id=? AND expo_push_token=?',
        [entrega.dispositivo_id, destino.usuario_id, destino.expo_push_token],
      );
    if (codigo === 'MessageRateExceeded') throw new Error('LIMITE_TEMPORARIO');
    const permitidos = [
      'DeviceNotRegistered',
      'MessageTooBig',
      'InvalidCredentials',
      'MismatchSenderId',
    ];
    await this.finalizar(
      entrega.id,
      'FALHOU',
      codigo && permitidos.includes(codigo) ? codigo : 'ERRO_PROVEDOR',
    );
  }
}
