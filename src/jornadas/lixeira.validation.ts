import { BadRequestException } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import { JornadaIdPipe } from './jornadas.validation.js';

export interface LoteJornadasDto {
  ids: string[];
}

/** Limite explícito e IDs únicos evitam lotes ambíguos ou locks sem limite. */
export class LoteJornadasPipe implements PipeTransform {
  transform(value: unknown): LoteJornadasDto {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new BadRequestException('Envie um objeto com ids.');
    const body = value as Record<string, unknown>;
    if (
      Object.keys(body).some((key) => key !== 'ids') ||
      !Array.isArray(body.ids) ||
      body.ids.length < 1 ||
      body.ids.length > 50
    )
      throw new BadRequestException(
        'Selecione de 1 a 50 jornadas. Somente ids é permitido.',
      );
    const pipe = new JornadaIdPipe();
    const ids = body.ids.map((id: unknown) => pipe.transform(id as string));
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('Não repita IDs no lote.');
    return { ids: ids.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)) };
  }
}
