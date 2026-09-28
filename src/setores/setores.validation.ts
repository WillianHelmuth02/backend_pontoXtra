import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';

export interface CriarSetorDto {
  nome: string;
}
export interface AtualizarSetorDto {
  nome?: string;
  ativo?: boolean;
}

export class SetorBodyPipe implements PipeTransform {
  constructor(private readonly parcial = false) {}

  transform(value: unknown): CriarSetorDto | AtualizarSetorDto {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Envie um objeto JSON.');
    }
    const body = value as Record<string, unknown>;
    const permitidos = this.parcial ? ['nome', 'ativo'] : ['nome'];
    if (Object.keys(body).some((key) => !permitidos.includes(key))) {
      throw new BadRequestException('O corpo contém campos não permitidos.');
    }
    const dto: AtualizarSetorDto = {};
    if (!this.parcial || 'nome' in body) {
      if (
        typeof body.nome !== 'string' ||
        !body.nome.trim() ||
        Array.from(body.nome.trim()).length > 100
      ) {
        throw new BadRequestException(
          'Nome deve conter entre 1 e 100 caracteres.',
        );
      }
      dto.nome = body.nome.trim();
    }
    if ('ativo' in body) {
      if (typeof body.ativo !== 'boolean') {
        throw new BadRequestException('Ativo deve ser true ou false.');
      }
      dto.ativo = body.ativo;
    }
    if (!Object.keys(dto).length) {
      throw new BadRequestException('Informe nome ou ativo para atualizar.');
    }
    return dto;
  }
}

@Injectable()
export class SetorIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (
      !/^[1-9]\d{0,19}$/.test(value) ||
      BigInt(value) > 18446744073709551615n
    ) {
      throw new BadRequestException(
        'ID do setor deve ser um inteiro positivo válido.',
      );
    }
    return value;
  }
}

