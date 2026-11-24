import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Not } from 'typeorm';
import { Jornada } from './jornada.entity.js';
import { buscarAutores, carregarHistorico } from './jornadas.autores.js';
import { HistoricoJornada } from './historico-jornada.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import type { Perfil } from '../usuarios/usuario.entity.js';
import { LoteJornadasPipe } from './lixeira.validation.js';
import type { LoteJornadasDto } from './lixeira.validation.js';

export type AcaoLixeira = 'EXCLUSAO' | 'RESTAURACAO' | 'EXCLUSAO_DEFINITIVA';
type Leitor = { id: string; perfil: Perfil };

@Injectable()
export class LixeiraService {
  constructor(@InjectDataSource() private readonly banco: DataSource) {}

  private escopo(usuario: Leitor) {
    return {
      excluida_em: Not(IsNull()),
      ...(usuario.perfil === 'RH' ? {} : { criada_por: usuario.id }),
    };
  }

  async listar(usuario: Leitor) {
    const jornadas = await this.banco.getRepository(Jornada).find({
      where: this.escopo(usuario),
      order: { excluida_em: 'DESC', id: 'DESC' },
    });
    const autores = await buscarAutores(
      this.banco,
      jornadas.map((j) => j.excluida_por),
    );
    return jornadas.map((j) =>
      Object.assign({}, j, {
        excluida_por_usuario: autores.get(j.excluida_por ?? '') ?? null,
      }),
    );
  }

  async detalhes(id: string, usuario: Leitor) {
    const jornada = await this.banco
      .getRepository(Jornada)
      .findOneBy({ id, ...this.escopo(usuario) });
    if (!jornada)
      throw new NotFoundException('Jornada não encontrada na lixeira.');
    const historico = await carregarHistorico(this.banco, id);
    return { jornada, historico };
  }

  operar(dto: LoteJornadasDto, acao: AcaoLixeira, autorId: string) {
    return this.banco.transaction(async (manager) => {
      const autor = await manager.findOne(Usuario, {
        where: { id: autorId },
        lock: { mode: 'pessimistic_read' },
      });
      if (
        !autor?.ativo ||
        !['OPERACIONAL', 'RH', 'ADMINISTRADOR'].includes(autor.perfil)
      )
        throw new ForbiddenException(
          'Usuário sem permissão para esta operação.',
        );

      // Ordenação determinística também é aplicada a chamadas internas ao service.
      const ids = new LoteJornadasPipe().transform(dto).ids;
      const jornadas: Jornada[] = [];
      for (const id of ids) {
        const jornada = await manager.findOne(Jornada, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!jornada)
          throw new NotFoundException(
            'Uma jornada selecionada não existe mais. Atualize a consulta.',
          );
        if (autor.perfil !== 'RH' && jornada.criada_por !== autorId)
          throw new ForbiddenException(
            'Somente o criador ou o RH pode excluir ou restaurar esta jornada.',
          );
        if (
          jornada.status !== 'CANCELADO' ||
          jornada.entrada_em ||
          jornada.inicio_intervalo_em ||
          jornada.fim_intervalo_em ||
          jornada.saida_em
        )
          throw new ConflictException(
            'Somente jornadas canceladas e sem marcações podem ser excluídas ou restauradas.',
          );
        if (acao === 'EXCLUSAO' ? !!jornada.excluida_em : !jornada.excluida_em)
          throw new ConflictException(
            acao === 'EXCLUSAO'
              ? 'Uma jornada já está na lixeira.'
              : 'Uma jornada não está mais na lixeira.',
          );
        jornadas.push(jornada);
      }

      // Nenhuma escrita acontece até validar todo o lote. FK exige filhos primeiro.
      if (acao === 'EXCLUSAO_DEFINITIVA') {
        await manager.delete(HistoricoJornada, { jornada_id: In(ids) });
        await manager.delete(Jornada, { id: In(ids) });
        // Não deixar snapshot/auditoria do registro eliminado após a purga.
        return { quantidade: ids.length, acao };
      }
      const rows: { agora: Date }[] = await manager.query(
        'SELECT CURRENT_TIMESTAMP AS agora',
      );
      const agora = rows[0]?.agora;
      if (!(agora instanceof Date) || !Number.isFinite(agora.getTime()))
        throw new ConflictException('Horário do servidor inválido.');
      for (const jornada of jornadas) {
        const anteriores = {
          status: jornada.status,
          excluida_em: jornada.excluida_em?.toISOString() ?? null,
          excluida_por: jornada.excluida_por ?? null,
        };
        const alteracoes =
          acao === 'EXCLUSAO'
            ? { excluida_em: agora, excluida_por: autorId }
            : { excluida_em: null, excluida_por: null };
        await manager.getRepository(Jornada).update(jornada.id, alteracoes);
        const historico = manager.getRepository(HistoricoJornada);
        await historico.save(
          historico.create({
            jornada_id: jornada.id,
            usuario_id: autorId,
            acao,
            descricao:
              acao === 'EXCLUSAO'
                ? 'Jornada enviada à lixeira.'
                : 'Jornada restaurada como Cancelado.',
            dados_anteriores: anteriores,
            dados_novos: {
              status: 'CANCELADO',
              excluida_em: alteracoes.excluida_em?.toISOString() ?? null,
              excluida_por: alteracoes.excluida_por,
            },
          }),
        );
      }
      return { quantidade: ids.length, acao };
    });
  }
}
