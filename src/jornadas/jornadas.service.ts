import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Between, DataSource, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import { Jornada } from './jornada.entity.js';
import { HistoricoJornada } from './historico-jornada.entity.js';
import { Prestador } from '../prestadores/prestador.entity.js';
import { Funcao } from '../funcoes/funcao.entity.js';
import { Setor } from '../setores/setor.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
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
        where: { prestador_id: dto.prestador_id, status: 'EM_ANDAMENTO' },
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
          status: 'EM_ANDAMENTO',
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
            valor_hora: jornada.valor_hora,
            status: jornada.status,
            criada_por: autorId,
          },
        }),
      );
      // Falha no histórico também desfaz a jornada; commit é gerenciado pelo TypeORM.
      return jornada;
    });
  }

  listar(dto: ConsultarJornadasDto) {
    const where: FindOptionsWhere<Jornada> = {};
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
    const jornada = await this.banco.getRepository(Jornada).findOneBy({ id });
    if (!jornada) throw new NotFoundException('Jornada não encontrada.');
    return jornada;
  }

  async historico(id: string) {
    await this.buscar(id);
    return this.banco
      .getRepository(HistoricoJornada)
      .find({
        where: { jornada_id: id },
        order: { criado_em: 'ASC', id: 'ASC' },
      });
  }
}
