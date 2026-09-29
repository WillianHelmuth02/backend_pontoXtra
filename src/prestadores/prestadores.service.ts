import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Prestador } from './prestador.entity.js';
import type {
  AtualizarPrestadorDto,
  CriarPrestadorDto,
} from './prestadores.validation.js';

/**
 * Executa as operações do cadastro com o repository TypeORM.
 * Entradas HTTP já passaram pelos pipes; chamadas diretas ao service não passam
 * por essa validação. Ausência e duplicidade são traduzidas em HTTP 404 e 409.
 */
@Injectable()
export class PrestadoresService {
  constructor(
    @InjectRepository(Prestador)
    private readonly prestadores: Repository<Prestador>,
  ) {}

  /** Sem filtro inclui todos; false busca inativos, sem excluir seus históricos. */
  listar(ativo?: boolean) {
    return this.prestadores.find({
      where: ativo === undefined ? {} : { ativo },
      order: { nome: 'ASC', id: 'ASC' },
    });
  }

  async buscar(id: string) {
    const prestador = await this.prestadores.findOneBy({ id });
    if (!prestador) throw new NotFoundException('Prestador não encontrado.');
    return prestador;
  }

  /** Começa ativo; contatos não informados são persistidos como NULL. */
  async criar(dto: CriarPrestadorDto) {
    let prestador: Prestador;
    try {
      // create monta o objeto; save executa o INSERT e devolve o ID gerado.
      prestador = await this.prestadores.save(
        this.prestadores.create({
          nome: dto.nome,
          documento: dto.documento,
          telefone: dto.telefone ?? null,
          email: dto.email ?? null,
          ativo: true,
        }),
      );
    } catch (error) {
      this.tratarErro(error);
    }
    // Releitura inclui as datas geradas pelo MySQL, sem inventar datas no service.
    return this.buscar(prestador.id);
  }

  /** PATCH altera somente os campos enviados; null remove telefone ou e-mail. */
  async atualizar(id: string, dto: AtualizarPrestadorDto) {
    await this.buscar(id);
    try {
      await this.prestadores.update(id, dto);
    } catch (error) {
      this.tratarErro(error);
    }
    // update retorna metadados; a consulta devolve os dados e a data atualizados.
    return this.buscar(id);
  }

  /** Preserva os vínculos. A reativação usa atualizar com { ativo: true }. */
  desativar(id: string) {
    return this.atualizar(id, { ativo: false });
  }

  /** A restrição UNIQUE do banco também protege contra cadastros concorrentes. */
  private tratarErro(error: unknown): never {
    if (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string }).code === 'ER_DUP_ENTRY'
    ) {
      throw new ConflictException(
        'Já existe um prestador com esse documento, inclusive entre os inativos.',
      );
    }
    throw error;
  }
}
