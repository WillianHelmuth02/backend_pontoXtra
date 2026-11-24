import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  In,
  IsNull,
  LessThanOrEqual,
  MoreThanOrEqual,
} from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import { Jornada } from './jornada.entity.js';
import { ESTADOS_ABERTOS } from './jornadas.aprovacao.js';
import { buscarAutores, carregarHistorico } from './jornadas.autores.js';
import { avisarJornada } from '../notificacoes/avisos.js';
import { HistoricoJornada } from './historico-jornada.entity.js';
import { Prestador } from '../prestadores/prestador.entity.js';
import { Funcao } from '../funcoes/funcao.entity.js';
import { Setor } from '../setores/setor.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { aplicarEvento, snapshotEventos } from './jornadas.eventos.js';
import type { EventoJornada } from './jornadas.eventos.js';
import { aplicarFluxo, snapshotFluxo } from './jornadas.fluxo.js';
import type { ComandoFluxo } from './jornadas.fluxo.js';
import type {
  ConsultarJornadasDto,
  CriarJornadaDto,
} from './jornadas.validation.js';

@Injectable()
export class JornadasService {
  constructor(@InjectDataSource() private readonly banco: DataSource) {}

  /**
   * RN05/RN06: valida cadastros ativos e impede duas jornadas em andamento.
   * O lock na linha do prestador serializa criações mesmo quando ainda não há
   * jornadas. Todas as leituras/gravações usam o manager da mesma transação.
   */
  criar(dto: CriarJornadaDto, autorId: string) {
    return this.banco.transaction(async (manager) => {
      const autor = await manager.findOne(Usuario, {
        where: { id: autorId },
        lock: { mode: 'pessimistic_read' },
      });
      if (!autor?.ativo || !['RH', 'OPERACIONAL'].includes(autor.perfil))
        throw new ForbiddenException(
          'Usuário não autorizado a criar jornadas.',
        );
      const prestador = await manager.findOne(Prestador, {
        where: { id: dto.prestador_id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!prestador) throw new NotFoundException('Prestador não encontrado.');
      if (!prestador.ativo)
        throw new ConflictException('Prestador está inativo.');

      // Leitura com lock vê a versão atual após aguardar outra criação no MySQL.
      const aberta = await manager.findOne(Jornada, {
        where: {
          prestador_id: dto.prestador_id,
          status: In([...ESTADOS_ABERTOS]),
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (aberta)
        throw new ConflictException(
          'Prestador já possui uma jornada em andamento.',
        );

      // Locks compartilhados permitem criações paralelas e protegem contra
      // alteração de preço/inativação dos cadastros até finalizar o INSERT.
      const funcao = await manager.findOne(Funcao, {
        where: { id: dto.funcao_id },
        lock: { mode: 'pessimistic_read' },
      });
      if (!funcao) throw new NotFoundException('Função não encontrada.');
      if (!funcao.ativo) throw new ConflictException('Função está inativa.');
      const setor = await manager.findOne(Setor, {
        where: { id: dto.setor_id },
        lock: { mode: 'pessimistic_read' },
      });
      if (!setor) throw new NotFoundException('Setor não encontrado.');
      if (!setor.ativo) throw new ConflictException('Setor está inativo.');
      if (
        !/^(0|[1-9]\d{0,7})\.\d{2}$/.test(funcao.valor_hora) ||
        Number(funcao.valor_hora) <= 0
      )
        throw new ConflictException(
          'Função não possui um valor por hora válido.',
        );

      const repo = manager.getRepository(Jornada);
      const salva = await repo.save(
        repo.create({
          ...dto,
          valor_hora: funcao.valor_hora,
          status: 'AGUARDANDO_AUTORIZACAO_REALIZACAO',
          legado_sem_aprovacao_previa: false,
          criada_por: autorId,
        }),
      );
      const jornada = await repo.findOneByOrFail({ id: salva.id });
      const historico = manager.getRepository(HistoricoJornada);
      await historico.save(
        historico.create({
          jornada_id: jornada.id,
          usuario_id: autorId,
          acao: 'CRIACAO',
          descricao: 'Jornada criada.',
          dados_anteriores: null,
          dados_novos: {
            prestador_id: jornada.prestador_id,
            funcao_id: jornada.funcao_id,
            setor_id: jornada.setor_id,
            data_jornada: jornada.data_jornada,
            chegada_prevista: jornada.chegada_prevista,
            saida_prevista: jornada.saida_prevista,
            valor_hora: jornada.valor_hora,
            status: jornada.status,
            criada_por: autorId,
          },
        }),
      );
      // Falha no histórico também desfaz a jornada; commit é gerenciado pelo TypeORM.
      await avisarJornada(
        manager,
        jornada,
        'CRIACAO_PENDENTE_REALIZACAO',
        autorId,
      );
      return jornada;
    });
  }

  /**
   * RN07–RN12/RN18: bloqueia a jornada até gravar evento, cálculo e histórico.
   * Uma repetição após o commit recebe 409, sem nova marcação ou novo histórico.
   */
  registrarEvento(id: string, evento: EventoJornada, autorId: string) {
    return this.banco.transaction(async (manager) => {
      const autor = await manager.findOne(Usuario, {
        where: { id: autorId },
        lock: { mode: 'pessimistic_read' },
      });
      if (!autor?.ativo || autor.perfil !== 'OPERACIONAL') {
        throw new ForbiddenException(
          'Somente o perfil Operacional pode registrar eventos.',
        );
      }
      const jornada = await manager.findOne(Jornada, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!jornada) throw new NotFoundException('Jornada não encontrada.');

      if (jornada.excluida_em)
        throw new ConflictException('Jornada na lixeira não aceita eventos.');

      // Capturado após adquirir o lock; CURRENT_TIMESTAMP tem precisão de segundos,
      // igual às colunas DATETIME existentes. O driver usa o fuso da conexão atual.
      const rows: { agora: Date }[] = await manager.query(
        'SELECT CURRENT_TIMESTAMP AS agora',
      );
      const alteracoes = aplicarEvento(jornada, evento, rows[0]?.agora);
      const anteriores = snapshotEventos(jornada);
      const repo = manager.getRepository(Jornada);
      await repo.update(id, alteracoes);
      const atualizada = await repo.findOneByOrFail({ id });
      const historico = manager.getRepository(HistoricoJornada);
      await historico.save(
        historico.create({
          jornada_id: id,
          usuario_id: autorId,
          acao: evento,
          descricao: `Evento ${evento} registrado pelo sistema.`,
          dados_anteriores: anteriores,
          dados_novos: snapshotEventos(atualizada),
        }),
      );
      await avisarJornada(manager, atualizada, evento, autorId);
      return atualizada;
    });
  }

  /** Decisão, correção e pagamento são serializados pelo mesmo lock dos eventos. */
  executarFluxo(id: string, comando: ComandoFluxo, autorId: string) {
    return this.banco.transaction(async (manager) => {
      const perfil = [
        'AUTORIZACAO',
        'REJEICAO',
        'AUTORIZACAO_REALIZACAO',
        'REJEICAO_REALIZACAO',
      ].includes(comando.acao)
        ? 'ADMINISTRADOR'
        : 'RH';
      const autor = await manager.findOne(Usuario, {
        where: { id: autorId },
        lock: { mode: 'pessimistic_read' },
      });
      const cancelamento = comando.acao === 'CANCELAMENTO';
      const perfisPermitidos = cancelamento
        ? ['OPERACIONAL', 'RH', 'ADMINISTRADOR']
        : [perfil];
      if (!autor?.ativo || !perfisPermitidos.includes(autor.perfil))
        throw new ForbiddenException(
          'Usuário sem permissão para esta operação.',
        );
      const jornada = await manager.findOne(Jornada, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!jornada) throw new NotFoundException('Jornada não encontrada.');
      if (jornada.excluida_em)
        throw new ConflictException(
          'Jornada na lixeira não aceita alterações do fluxo.',
        );
      // Conferido após o lock: o ID do autor vem da sessão, nunca do corpo.
      // RH mantém sua permissão de cancelamento; demais perfis só excluem a própria.
      if (
        cancelamento &&
        autor.perfil !== 'RH' &&
        jornada.criada_por !== autorId
      ) {
        throw new ForbiddenException(
          'Somente o criador da jornada ou o RH pode excluí-la.',
        );
      }
      const rows: { agora: Date }[] = await manager.query(
        'SELECT CURRENT_TIMESTAMP AS agora',
      );
      const alteracoes = aplicarFluxo(
        jornada,
        comando,
        autorId,
        rows[0]?.agora,
      );
      const anteriores = snapshotFluxo(jornada);
      const repo = manager.getRepository(Jornada);
      await repo.update(id, alteracoes);
      const atualizada = await repo.findOneByOrFail({ id });
      const historico = manager.getRepository(HistoricoJornada);
      await historico.save(
        historico.create({
          jornada_id: id,
          usuario_id: autorId,
          acao: comando.acao,
          descricao: `Operação ${comando.acao} registrada.`,
          dados_anteriores: anteriores,
          // Autor e instante já são colunas do histórico. O motivo acompanha o
          // snapshot para ficar preservado sem reutilizar campos de rejeição.
          dados_novos: {
            ...snapshotFluxo(atualizada),
            ...(comando.acao === 'CANCELAMENTO'
              ? { justificativa_cancelamento: comando.justificativa }
              : {}),
          },
        }),
      );
      await avisarJornada(manager, atualizada, comando.acao, autorId);
      return atualizada;
    });
  }

  listar(dto: ConsultarJornadasDto) {
    const where: FindOptionsWhere<Jornada> = { excluida_em: IsNull() };
    if (dto.prestador_id) where.prestador_id = dto.prestador_id;
    if (dto.status) where.status = dto.status;
    if (dto.data_inicio && dto.data_fim)
      where.data_jornada = Between(dto.data_inicio, dto.data_fim);
    else if (dto.data_inicio)
      where.data_jornada = MoreThanOrEqual(dto.data_inicio);
    else if (dto.data_fim) where.data_jornada = LessThanOrEqual(dto.data_fim);
    return this.banco
      .getRepository(Jornada)
      .find({ where, order: { data_jornada: 'DESC', id: 'DESC' } });
  }

  async buscar(id: string) {
    const jornada = await this.banco
      .getRepository(Jornada)
      .findOneBy({ id, excluida_em: IsNull() });
    if (!jornada) throw new NotFoundException('Jornada não encontrada.');
    return jornada;
  }

  async detalhar(id: string) {
    const jornada = await this.buscar(id);
    const autores = await buscarAutores(this.banco, [
      jornada.realizacao_decidida_por,
      jornada.decidida_por,
    ]);
    return Object.assign({}, jornada, {
      realizacao_decidida_por_usuario:
        autores.get(jornada.realizacao_decidida_por ?? '') ?? null,
      decidida_por_usuario: autores.get(jornada.decidida_por ?? '') ?? null,
    });
  }

  async historico(id: string) {
    await this.buscar(id);
    return carregarHistorico(this.banco, id);
  }
}
