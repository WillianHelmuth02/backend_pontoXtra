import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';

// Interfaces descrevem os contratos; os pipes validam o JSON em execução.
export interface CriarPrestadorDto {
  nome: string;
  documento: string;
  telefone?: string | null;
  email?: string | null;
}

export interface AtualizarPrestadorDto {
  nome?: string;
  documento?: string;
  telefone?: string | null;
  email?: string | null;
  ativo?: boolean;
}

/**
 * No cadastro exige nome e documento; na edição aceita somente os campos enviados.
 * null limpa contatos opcionais; campo omitido preserva o valor existente.
 * IDs e datas são controlados pelo banco e não podem ser enviados pelo cliente.
 */
export class PrestadorBodyPipe implements PipeTransform {
  constructor(private readonly parcial = false) {}

  transform(value: unknown): CriarPrestadorDto | AtualizarPrestadorDto {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Envie um objeto JSON.');
    }
    const body = value as Record<string, unknown>;
    const permitidos = ['nome', 'documento', 'telefone', 'email'];
    if (this.parcial) permitidos.push('ativo');
    if (Object.keys(body).some((key) => !permitidos.includes(key))) {
      throw new BadRequestException('O corpo contém campos não permitidos.');
    }

    const dto: AtualizarPrestadorDto = {};
    if (!this.parcial || 'nome' in body) {
      dto.nome = validarTexto(body.nome, 'Nome', 150);
    }
    if (!this.parcial || 'documento' in body) {
      // Documento é genérico: preserva pontuação e zeros, sem presumir CPF/CNPJ.
      dto.documento = validarTexto(body.documento, 'Documento', 30);
    }
    if ('telefone' in body) {
      dto.telefone =
        body.telefone === null
          ? null
          : validarTexto(body.telefone, 'Telefone', 25);
    }
    if ('email' in body) {
      dto.email =
        body.email === null ? null : validarTexto(body.email, 'E-mail', 180);
      // Validação básica de formato, sem tentar confirmar a existência do endereço.
      if (dto.email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dto.email)) {
        throw new BadRequestException('Informe um e-mail válido.');
      }
    }
    if ('ativo' in body) {
      if (typeof body.ativo !== 'boolean') {
        throw new BadRequestException('Ativo deve ser true ou false.');
      }
      dto.ativo = body.ativo;
    }
    if (!Object.keys(dto).length) {
      throw new BadRequestException(
        'Informe ao menos um campo para atualizar.',
      );
    }
    return dto;
  }
}

/** Remove espaços externos e conta pontos de código Unicode, como em setores. */
function validarTexto(value: unknown, campo: string, limite: number): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    Array.from(value.trim()).length > limite
  ) {
    throw new BadRequestException(
      `${campo} deve conter entre 1 e ${limite} caracteres.`,
    );
  }
  return value.trim();
}

/** Valida BIGINT UNSIGNED positivo sem converter o ID para number. */
@Injectable()
export class PrestadorIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (
      !/^[1-9]\d{0,19}$/.test(value) ||
      BigInt(value) > 18446744073709551615n
    ) {
      throw new BadRequestException(
        'ID do prestador deve ser um inteiro positivo válido.',
      );
    }
    return value;
  }
}
