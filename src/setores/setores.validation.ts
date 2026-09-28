import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';

// DTOs descrevem os dados aceitos pelo service. As interfaces só existem na
// checagem de tipos; a validação do JSON recebido é feita pelos pipes abaixo.
export interface CriarSetorDto {
  nome: string;
}
export interface AtualizarSetorDto {
  nome?: string;
  ativo?: boolean;
}

/**
 * Valida o corpo em tempo de execução e devolve apenas os campos aceitos.
 * parcial=false: cadastro com nome obrigatório; ativo é definido pelo service.
 * parcial=true: edição com nome e/ou ativo, exigindo ao menos um campo.
 * Entradas inválidas geram BadRequestException (HTTP 400).
 */
export class SetorBodyPipe implements PipeTransform {
  constructor(private readonly parcial = false) {}

  transform(value: unknown): CriarSetorDto | AtualizarSetorDto {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Envie um objeto JSON.');
    }
    const body = value as Record<string, unknown>;
    // A lista explícita impede, por exemplo, que o cliente tente definir o ID.
    const permitidos = this.parcial ? ['nome', 'ativo'] : ['nome'];
    if (Object.keys(body).some((key) => !permitidos.includes(key))) {
      throw new BadRequestException('O corpo contém campos não permitidos.');
    }
    const dto: AtualizarSetorDto = {};
    if (!this.parcial || 'nome' in body) {
      // trim remove espaços externos; Array.from conta pontos de código Unicode,
      // evitando contar duas vezes caracteres representados por pares UTF-16.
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
      // No corpo JSON, exige boolean real: a string "false" não é convertida.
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

/**
 * Aceita apenas IDs decimais positivos, sem zeros à esquerda, até o limite
 * de BIGINT UNSIGNED do MySQL (2^64 - 1). BigInt permite comparar esse limite
 * sem perda de precisão; o retorno continua string para o repository e o JSON.
 */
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

