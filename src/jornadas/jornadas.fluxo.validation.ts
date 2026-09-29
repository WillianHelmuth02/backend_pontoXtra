import { BadRequestException } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import { validarData } from './jornadas.validation.js';

export interface CorrecaoJornadaDto {
  entrada_em?: Date;
  inicio_intervalo_em?: Date | null;
  fim_intervalo_em?: Date | null;
  saida_em?: Date;
  valor_hora?: string;
  data_jornada?: string;
}
export interface RejeicaoDto {
  justificativa: string;
}
export interface PagamentoDto {
  data_pagamento: string;
}

function objeto(value: unknown, campos: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Envie um objeto JSON.');
  const body = value as Record<string, unknown>;
  if (
    !Object.keys(body).length ||
    Object.keys(body).some((key) => !campos.includes(key))
  )
    throw new BadRequestException(
      'Informe somente os campos permitidos, sem corpo vazio.',
    );
  return body;
}

/** UTC explícito evita interpretar horários manuais no fuso do computador do cliente. */
function horario(value: unknown): Date {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.000)?Z$/.test(value)
  )
    throw new BadRequestException(
      'Horário deve ser ISO UTC com segundos, por exemplo 2026-09-28T11:00:00Z.',
    );
  validarData(value.slice(0, 10));
  const data = new Date(value);
  if (
    !Number.isFinite(data.getTime()) ||
    data.toISOString() !== value.replace(/(?:\.000)?Z$/, '.000Z')
  )
    throw new BadRequestException('Horário inválido.');
  return data;
}

export class CorrecaoBodyPipe implements PipeTransform {
  transform(value: unknown): CorrecaoJornadaDto {
    const body = objeto(value, [
      'entrada_em',
      'inicio_intervalo_em',
      'fim_intervalo_em',
      'saida_em',
      'valor_hora',
      'data_jornada',
    ]);
    const dto: CorrecaoJornadaDto = {};
    for (const campo of ['entrada_em', 'saida_em'] as const)
      if (campo in body) dto[campo] = horario(body[campo]);
    for (const campo of ['inicio_intervalo_em', 'fim_intervalo_em'] as const)
      if (campo in body)
        dto[campo] = body[campo] === null ? null : horario(body[campo]);
    if ('data_jornada' in body)
      dto.data_jornada = validarData(body.data_jornada);
    if ('valor_hora' in body) {
      const texto =
        typeof body.valor_hora === 'string' ||
        typeof body.valor_hora === 'number'
          ? String(body.valor_hora)
          : '';
      if (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(texto) || Number(texto) <= 0)
        throw new BadRequestException(
          'Valor por hora deve estar entre 0.01 e 99999999.99, com até duas casas decimais.',
        );
      const [inteiro, decimal = ''] = texto.split('.');
      dto.valor_hora = `${inteiro}.${decimal.padEnd(2, '0')}`;
    }
    return dto;
  }
}
export class RejeicaoBodyPipe implements PipeTransform {
  transform(value: unknown): RejeicaoDto {
    const body = objeto(value, ['justificativa']);
    if (
      typeof body.justificativa !== 'string' ||
      !body.justificativa.trim() ||
      Array.from(body.justificativa.trim()).length > 1000
    )
      throw new BadRequestException(
        'Justificativa deve conter entre 1 e 1000 caracteres.',
      );
    return { justificativa: body.justificativa.trim() };
  }
}
export class PagamentoBodyPipe implements PipeTransform {
  transform(value: unknown): PagamentoDto {
    const body = objeto(value, ['data_pagamento']);
    return { data_pagamento: validarData(body.data_pagamento) };
  }
}
