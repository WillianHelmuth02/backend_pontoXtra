import { BadRequestException } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import { JornadasQueryPipe } from '../jornadas/jornadas.validation.js';
import type { ConsultarJornadasDto } from '../jornadas/jornadas.validation.js';

export interface RelatorioQueryDto extends ConsultarJornadasDto {
  pagina: number;
  limite: number;
}

/** Reutiliza o contrato de filtros das jornadas e acrescenta paginação limitada. */
export class RelatorioQueryPipe implements PipeTransform {
  transform(value: unknown): RelatorioQueryDto {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new BadRequestException('Filtros inválidos.');
    const { pagina, limite, ...filtros } = value as Record<string, unknown>;
    const inteiro = (valor: unknown, padrao: number, maximo: number) => {
      if (valor === undefined) return padrao;
      if (
        typeof valor !== 'string' ||
        !/^[1-9]\d{0,6}$/.test(valor) ||
        Number(valor) > maximo
      )
        throw new BadRequestException(
          `Paginação deve ser um inteiro entre 1 e ${maximo}.`,
        );
      return Number(valor);
    };
    return {
      ...new JornadasQueryPipe().transform(filtros),
      pagina: inteiro(pagina, 1, 1000000),
      limite: inteiro(limite, 50, 100),
    };
  }
}
