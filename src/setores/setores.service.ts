import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Setor } from './setor.entity.js';
import type { AtualizarSetorDto, CriarSetorDto } from './setores.validation.js';

@Injectable()
export class SetoresService {
  constructor(
    @InjectRepository(Setor) private readonly setores: Repository<Setor>,
  ) {}

  listar(ativo?: boolean) {
    return this.setores.find({
      where: ativo === undefined ? {} : { ativo },
      order: { nome: 'ASC', id: 'ASC' },
    });
  }

  async buscar(id: string) {
    const setor = await this.setores.findOneBy({ id });
    if (!setor) throw new NotFoundException('Setor não encontrado.');
    return setor;
  }

  async criar(dto: CriarSetorDto) {
    try {
      return await this.setores.save(
        this.setores.create({ nome: dto.nome, ativo: true }),
      );
    } catch (error) {
      this.tratarErro(error);
    }
  }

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

  desativar(id: string) {
    return this.atualizar(id, { ativo: false });
  }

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
