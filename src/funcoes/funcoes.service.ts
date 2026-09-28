import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Funcao } from './funcao.entity.js';
import type {
  AtualizarFuncaoDto,
  CriarFuncaoDto,
} from './funcoes.validation.js';

/**
 * Executa as operações de funções por meio do repository do TypeORM.
 * Recebe dados já validados pelos pipes nas chamadas HTTP e converte os
 * casos esperados de ausência e duplicidade em respostas 404 e 409.
 * Chamadas diretas de outros services não passam pelos pipes do controller.
 */
@Injectable()
export class FuncoesService {
  constructor(
    @InjectRepository(Funcao) private readonly funcoes: Repository<Funcao>,
  ) {}

  /** Lista por nome e ID; undefined não filtra, enquanto false busca inativos. */
  listar(ativo?: boolean) {
    return this.funcoes.find({
      where: ativo === undefined ? {} : { ativo },
      order: { nome: 'ASC', id: 'ASC' },
    });
  }

  /** Centraliza a consulta e o erro 404 usado também antes de atualizar. */
  async buscar(id: string) {
    const funcao = await this.funcoes.findOneBy({ id });
    if (!funcao) throw new NotFoundException('Função não encontrada.');
    return funcao;
  }

  /** Toda nova função começa ativa, independentemente de um valor padrão no banco. */
  async criar(dto: CriarFuncaoDto) {
    try {
      // create monta o objeto em memória; save executa a gravação no banco.
      return await this.funcoes.save(
        this.funcoes.create({
          nome: dto.nome,
          valor_hora: dto.valor_hora,
          ativo: true,
        }),
      );
    } catch (error) {
      this.tratarErro(error);
    }
  }

  /**
   * Verifica a existência, altera somente os campos recebidos e consulta o resultado.
   * update retorna metadados da operação, por isso a leitura final devolve a entidade.
   * Alterar valor_hora aqui não altera o valor histórico armazenado nas jornadas.
   */
  async atualizar(id: string, dto: AtualizarFuncaoDto) {
    await this.buscar(id);
    try {
      // Atualiza somente os campos enviados, preservando alterações concorrentes nos demais.
      await this.funcoes.update(id, dto);
    } catch (error) {
      this.tratarErro(error);
    }
    return this.buscar(id);
  }

  /** Reutiliza a atualização sem apagar a função ou seu histórico de vínculos. */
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
        'Já existe uma função com esse nome, inclusive entre as inativas.',
      );
    }
    throw error;
  }
}
