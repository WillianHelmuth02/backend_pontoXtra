import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import { STATUS_JORNADA } from './jornada.entity.js';
import type { StatusJornada } from './jornada.entity.js';

export interface CriarJornadaDto {
  prestador_id: string;
  funcao_id: string;
  setor_id: string;
  data_jornada: string;
  chegada_prevista?: string;
  saida_prevista?: string;
}
export interface ConsultarJornadasDto {
  prestador_id?: string;
  status?: StatusJornada;
  data_inicio?: string;
  data_fim?: string;
}

function objeto(value: unknown, permitidos: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Envie um objeto com os campos permitidos.');
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some((key) => !permitidos.includes(key)))
    throw new BadRequestException('Há campos não permitidos.');
  return body;
}

/** IDs são strings para preservar toda a faixa de BIGINT UNSIGNED. */
function validarId(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,19}$/.test(value) ||
    BigInt(value) > 18446744073709551615n
  )
    throw new BadRequestException(
      'IDs devem ser strings com inteiros positivos válidos.',
    );
  return value;
}

/** Valida calendário e faixa DATE do MySQL sem aceitar normalização de datas inválidas. */
export function validarData(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value))
    throw new BadRequestException(
      'Data deve estar no formato YYYY-MM-DD, entre 1000 e 9999.',
    );
  const [ano, mes, dia] = value.split('-').map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  if (
    data.getUTCFullYear() !== ano ||
    data.getUTCMonth() !== mes - 1 ||
    data.getUTCDate() !== dia
  )
    throw new BadRequestException('Informe uma data de calendário válida.');
  return value;
}

export function validarHoraPrevista(value: unknown): string {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    throw new BadRequestException('Horário previsto deve estar no formato HH:mm.');
  return value;
}

/** O cliente não escolhe autor, valor por hora, status, eventos ou totais. */
export class JornadaBodyPipe implements PipeTransform {
  transform(value: unknown): CriarJornadaDto {
    const body = objeto(value, [
      'prestador_id',
      'funcao_id',
      'setor_id',
      'data_jornada',
      'chegada_prevista',
      'saida_prevista',
    ]);
    return {
      prestador_id: validarId(body.prestador_id),
      funcao_id: validarId(body.funcao_id),
      setor_id: validarId(body.setor_id),
      data_jornada: validarData(body.data_jornada),
      chegada_prevista: validarHoraPrevista(body.chegada_prevista),
      saida_prevista: validarHoraPrevista(body.saida_prevista),
    };
  }
}

/** Filtros combináveis; datas inicial e final são inclusivas e podem ser usadas sozinhas. */
export class JornadasQueryPipe implements PipeTransform {
  transform(value: unknown): ConsultarJornadasDto {
    const query = objeto(value, [
      'prestador_id',
      'status',
      'data_inicio',
      'data_fim',
    ]);
    const dto: ConsultarJornadasDto = {};
    if ('prestador_id' in query)
      dto.prestador_id = validarId(query.prestador_id);
    if ('status' in query) {
      if (!STATUS_JORNADA.includes(query.status as StatusJornada))
        throw new BadRequestException('Status de jornada inválido.');
      dto.status = query.status as StatusJornada;
    }
    if ('data_inicio' in query)
      dto.data_inicio = validarData(query.data_inicio);
    if ('data_fim' in query) dto.data_fim = validarData(query.data_fim);
    if (dto.data_inicio && dto.data_fim && dto.data_inicio > dto.data_fim)
      throw new BadRequestException(
        'Data inicial não pode ser posterior à final.',
      );
    return dto;
  }
}

@Injectable()
export class JornadaIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    return validarId(value);
  }
}

/** Eventos usam somente o relógio do servidor; nenhum campo do cliente é aceito. */
export class EventoBodyPipe implements PipeTransform {
  transform(value: unknown): void {
    if (value === undefined) return;
    objeto(value, []);
  }
}
