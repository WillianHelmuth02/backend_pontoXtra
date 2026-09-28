import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Setor } from './setor.entity.js';
import type { AtualizarSetorDto, CriarSetorDto } from './setores.validation.js';

/**
 * Executa as operações de setores por meio do repository do TypeORM.
 * Recebe dados já validados pelos pipes nas chamadas HTTP e converte os
 * casos esperados de ausência e duplicidade em respostas 404 e 409.
 * Chamadas diretas de outros services não passam pelos pipes do controller.
 */
@Injectable()
export class SetoresService {
  constructor(
    @InjectRepository(Setor) private readonly setores: Repository<Setor>,
  ) {}

  /** Lista por nome e ID; undefined não filtra, enquanto false busca inativos. */
  listar(ativo?: boolean) {
    return this.setores.find({
      where: ativo === undefined ? {} : { ativo },
      order: { nome: 'ASC', id: 'ASC' },
    });
  }

  /** Centraliza a consulta e o erro 404 usado também antes de atualizar. */
  async buscar(id: string) {
    const setor = await this.setores.findOneBy({ id });
    if (!setor) throw new NotFoundException('Setor não encontrado.');
    return setor;
  }

  /** Todo novo setor começa ativo, independentemente de um valor padrão no banco. */
  async criar(dto: CriarSetorDto) {
    try {
      // create monta o objeto em memória; save executa a gravação no banco.
      return await this.setores.save(
        this.setores.create({ nome: dto.nome, ativo: true }),
      );
    } catch (error) {
      this.tratarErro(error);
    }
  }

  /**
   * Verifica a existência, altera somente os campos recebidos e consulta o resultado.
   * update retorna metadados da operação, por isso a leitura final devolve a entidade.
   */
  async atualizar(id: string, dto: AtualizarSetorDto) {
    await this.buscar(id);
    try {
      // Atualiza somente os campos enviados, preservando alterações concorrentes nos demais.
      await this.setores.update(id, dto);
    } catch (error) {
      this.tratarErro(error);
    }
    return this.buscar(id);
  }

  /** Reutiliza a atualização sem apagar o setor ou seu histórico de vínculos. */
  desativar(id: string) {
    return this.atualizar(id, { ativo: false });
  }

  /**
   * A restrição UNIQUE do MySQL decide a duplicidade, inclusive em gravações
   * concorrentes e conforme a collation da tabela. Demais erros são propagados;
   * never indica que este método sempre lança uma exceção.
   */
  private tratarErro(error: unknown): never {
    if (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string }).code === 'ER_DUP_ENTRY'
    ) {
      throw new ConflictException(
        'Já existe um setor com esse nome, inclusive entre os inativos.',
      );
    }
    throw error;
  }
}
