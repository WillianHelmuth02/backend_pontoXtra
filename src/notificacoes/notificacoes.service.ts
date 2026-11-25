import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export function idValido(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[1-9]\d{0,19}$/.test(value) &&
    BigInt(value) <= 18446744073709551615n
  );
}
export function dispositivoValido(body: unknown): {
  token: string;
  plataforma: string;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new BadRequestException('Dispositivo inválido.');
  const valor = body as Record<string, unknown>;
  if (
    Object.keys(valor).some((k) => !['token', 'plataforma'].includes(k)) ||
    typeof valor.token !== 'string' ||
    valor.token.length > 255 ||
    !/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$/.test(valor.token) ||
    !['android', 'ios'].includes(String(valor.plataforma))
  )
    throw new BadRequestException('Dispositivo inválido.');
  return { token: valor.token, plataforma: valor.plataforma as string };
}

@Injectable()
export class NotificacoesService {
  constructor(@InjectDataSource() private readonly banco: DataSource) {}

  async listar(usuarioId: string, query: Record<string, unknown>) {
    if (
      Object.keys(query).some((k) => k !== 'antes') ||
      (query.antes !== undefined && !idValido(query.antes))
    )
      throw new BadRequestException('Cursor inválido.');
    const jornadas = 'FROM notificacoes n JOIN jornadas j ON j.id=n.jornada_id';
    const filtro = 'WHERE n.usuario_id=? AND j.excluida_em IS NULL';
    const itens: { id: string }[] = await this.banco.query(
      `SELECT n.id,n.jornada_id,n.tipo,n.titulo,n.mensagem,n.lida_em,n.criada_em,p.nome AS prestador_nome,
              DATE_FORMAT(j.data_jornada, '%Y-%m-%d') AS data_jornada
       ${jornadas} LEFT JOIN prestadores p ON p.id=j.prestador_id
       ${filtro} ${query.antes ? 'AND n.id < ?' : ''} ORDER BY n.id DESC LIMIT 51`,
      query.antes ? [usuarioId, query.antes] : [usuarioId],
    );
    const contagem: { total: string }[] = await this.banco.query(
      `SELECT COUNT(*) AS total ${jornadas} ${filtro} AND n.lida_em IS NULL`,
      [usuarioId],
    );
    return {
      itens: itens.slice(0, 50),
      nao_lidas: Number(contagem[0].total),
      proximo: itens.length > 50 ? itens[49].id : null,
    };
  }

  async ler(usuarioId: string, id: string) {
    if (!idValido(id)) throw new BadRequestException('Aviso inválido.');
    const result: { affectedRows: number } = await this.banco.query(
      `UPDATE notificacoes n JOIN jornadas j ON j.id=n.jornada_id SET n.lida_em=COALESCE(n.lida_em,CURRENT_TIMESTAMP) WHERE n.id=? AND n.usuario_id=? AND j.excluida_em IS NULL`,
      [id, usuarioId],
    );
    if (!result.affectedRows) {
      const rows: unknown[] = await this.banco.query(
        'SELECT n.id FROM notificacoes n JOIN jornadas j ON j.id=n.jornada_id WHERE n.id=? AND n.usuario_id=? AND j.excluida_em IS NULL',
        [id, usuarioId],
      );
      if (!rows.length) throw new NotFoundException('Aviso não encontrado.');
    }
  }

  registrar(usuarioId: string, body: unknown) {
    const dto = dispositivoValido(body);
    return this.banco.transaction(async (manager) => {
      // Serializa o limite por usuário; token pode ser reassociado ao trocar conta.
      const usuarios: unknown[] = await manager.query(
        'SELECT id FROM usuarios WHERE id=? AND ativo=1 FOR UPDATE',
        [usuarioId],
      );
      if (!usuarios.length) throw new ForbiddenException('Usuário inativo.');
      const atuais: { total: string }[] = await manager.query(
        'SELECT COUNT(*) AS total FROM dispositivos_notificacao WHERE usuario_id=? AND ativo=1 AND expo_push_token<>?',
        [usuarioId, dto.token],
      );
      if (Number(atuais[0].total) >= 10)
        throw new ConflictException('Limite de dispositivos atingido.');
      await manager.query(
        `INSERT INTO dispositivos_notificacao (usuario_id,expo_push_token,plataforma,ativo) VALUES (?,?,?,1) ON DUPLICATE KEY UPDATE usuario_id=VALUES(usuario_id),plataforma=VALUES(plataforma),ativo=1`,
        [usuarioId, dto.token, dto.plataforma],
      );
    });
  }

  async remover(usuarioId: string, body: unknown) {
    const dto = dispositivoValido(body);
    await this.banco.query(
      'UPDATE dispositivos_notificacao SET ativo=0 WHERE usuario_id=? AND expo_push_token=?',
      [usuarioId, dto.token],
    );
  }
}
