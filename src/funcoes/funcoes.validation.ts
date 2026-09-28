import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';

// DTOs descrevem os dados aceitos pelo service. As interfaces só existem na
// checagem de tipos; a validação do JSON recebido é feita pelos pipes abaixo.
export interface CriarFuncaoDto {
  nome: string;
  valor_hora: string;
}
export interface AtualizarFuncaoDto {
  nome?: string;
  valor_hora?: string;
  ativo?: boolean;
}

/**
 * Valida o corpo em tempo de execução e devolve apenas os campos aceitos.
 * parcial=false: nome e valor_hora obrigatórios; ativo é definido pelo service.
 * parcial=true: edição de nome, valor_hora e/ou ativo, com ao menos um campo.
 * Entradas inválidas geram BadRequestException (HTTP 400).
 */
export class FuncaoBodyPipe implements PipeTransform {
  constructor(private readonly parcial = false) {}

  transform(value: unknown): CriarFuncaoDto | AtualizarFuncaoDto {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('Envie um objeto JSON.');
    }
    const body = value as Record<string, unknown>;
    // A lista explícita impede, por exemplo, que o cliente tente definir o ID.
    const permitidos = this.parcial
      ? ['nome', 'valor_hora', 'ativo']
      : ['nome', 'valor_hora'];
    if (Object.keys(body).some((key) => !permitidos.includes(key))) {
      throw new BadRequestException('O corpo contém campos não permitidos.');
    }
    const dto: AtualizarFuncaoDto = {};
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
    if (!this.parcial || 'valor_hora' in body) {
      dto.valor_hora = validarValorHora(body.valor_hora);
    }
    if ('ativo' in body) {
      // No corpo JSON, exige boolean real: a string "false" não é convertida.
      if (typeof body.ativo !== 'boolean') {
        throw new BadRequestException('Ativo deve ser true ou false.');
      }
      dto.ativo = body.ativo;
    }
    if (!Object.keys(dto).length) {
      throw new BadRequestException(
        'Informe nome, valor_hora ou ativo para atualizar.',
      );
    }
    return dto;
  }
}

/**
 * Aceita número JSON ou texto decimal com ponto e até duas casas decimais.
 * Normaliza para string com duas casas sem arredondar valores inválidos.
 * DECIMAL(10,2) permite oito dígitos inteiros; o menor valor aceito é 0.01.
 */
function validarValorHora(value: unknown): string {
  const texto =
    typeof value === 'number' || typeof value === 'string' ? String(value) : '';
  if (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(texto) || Number(texto) <= 0) {
    throw new BadRequestException(
      'Valor por hora deve estar entre 0.01 e 99999999.99, com até duas casas decimais e ponto como separador.',
    );
  }
  const [inteiro, decimal = ''] = texto.split('.');
  return `${inteiro}.${decimal.padEnd(2, '0')}`;
}

/**
 * Aceita apenas IDs decimais positivos, sem zeros à esquerda, até o limite
 * de BIGINT UNSIGNED do MySQL (2^64 - 1). BigInt permite comparar esse limite
 * sem perda de precisão; o retorno continua string para o repository e o JSON.
 */
@Injectable()
export class FuncaoIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (
      !/^[1-9]\d{0,19}$/.test(value) ||
      BigInt(value) > 18446744073709551615n
    ) {
      throw new BadRequestException(
        'ID da função deve ser um inteiro positivo válido.',
      );
    }
    return value;
  }
}
