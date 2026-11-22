import { BadRequestException } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import { JornadaIdPipe, JornadasQueryPipe } from '../jornadas/jornadas.validation.js';
import type { ConsultarJornadasDto } from '../jornadas/jornadas.validation.js';

export interface FiltrosRelatorio extends ConsultarJornadasDto {
  setor_id?: string;
  busca?: string;
}

export class FiltrosRelatorioPipe implements PipeTransform {
  transform(value: unknown): FiltrosRelatorio {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new BadRequestException('Filtros inválidos.');
    const { setor_id, busca, ...base } = value as Record<string, unknown>;
    const dto: FiltrosRelatorio = new JornadasQueryPipe().transform(base);
    if (setor_id !== undefined) {
      if (typeof setor_id !== 'string') throw new BadRequestException('Setor inválido.');
      dto.setor_id = new JornadaIdPipe().transform(setor_id);
    }
    if (busca !== undefined) {
      if (typeof busca !== 'string' || busca.length > 120) throw new BadRequestException('Pesquisa inválida.');
      dto.busca = busca.trim();
    }
    return dto;
  }
}

export interface RelatorioQueryDto extends FiltrosRelatorio {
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
      ...new FiltrosRelatorioPipe().transform(filtros),
      pagina: inteiro(pagina, 1, 1000000),
      limite: inteiro(limite, 50, 100),
    };
  }
}
