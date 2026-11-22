import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Jornada, STATUS_JORNADA } from '../jornadas/jornada.entity.js';
import type { StatusJornada } from '../jornadas/jornada.entity.js';
import { Prestador } from '../prestadores/prestador.entity.js';
import { Setor } from '../setores/setor.entity.js';
import type { FiltrosRelatorio, RelatorioQueryDto } from './relatorios.validation.js';

interface LinhaRelatorio {
  id: string;
  prestador_id: string;
  prestador_nome: string | null;
  data_jornada: string;
  minutos_trabalhados: number | null;
  valor_hora: string;
  valor_calculado: string | null;
  status: StatusJornada;
}
interface GrupoTotal {
  status: StatusJornada;
  quantidade: string;
  sem_calculo: string;
  minutos_trabalhados: string;
  valor_calculado: string;
}

/** Duração HH:MM, sem limite de 24 horas e sem arredondar minutos em horas decimais. */
function horas(minutos: string | number): string {
  const valor = BigInt(minutos);
  return `${String(valor / 60n).padStart(2, '0')}:${String(valor % 60n).padStart(2, '0')}`;
}
function centavos(valor: string): bigint {
  const [inteiro, fracao = ''] = valor.split('.');
  return BigInt(inteiro) * 100n + BigInt(fracao.padEnd(2, '0'));
}
function dinheiro(valor: bigint): string {
  return `${valor / 100n}.${String(valor % 100n).padStart(2, '0')}`;
}

/** Consultas somente leitura: usam valores persistidos, sem recalcular ou alterar jornadas. */
@Injectable()
export class RelatoriosService {
  constructor(@InjectDataSource() private readonly banco: DataSource) {}

  private consulta(dto: FiltrosRelatorio) {
    const query = this.banco.getRepository(Jornada).createQueryBuilder('j');
    query.andWhere('j.excluida_em IS NULL');
    // Valores sempre parametrizados. Não há concatenação de filtros em SQL.
    query.leftJoin(Prestador, 'p', 'p.id = j.prestador_id');
    if (dto.busca)
      query.andWhere('LOCATE(:busca, p.nome) > 0', { busca: dto.busca });
    if (dto.setor_id)
      query.andWhere('j.setor_id = :setor_id', { setor_id: dto.setor_id });
    if (dto.prestador_id)
      query.andWhere('j.prestador_id = :prestador_id', {
        prestador_id: dto.prestador_id,
      });
    if (dto.status)
      query.andWhere('j.status = :status', { status: dto.status });
    if (dto.data_inicio)
      query.andWhere('j.data_jornada >= :data_inicio', {
        data_inicio: dto.data_inicio,
      });
    if (dto.data_fim)
      query.andWhere('j.data_jornada <= :data_fim', { data_fim: dto.data_fim });
    return query;
  }

  async jornadas(dto: RelatorioQueryDto, criador?: string) {
    const query = this.consulta(dto)
      .leftJoin(Setor, 's', 's.id = j.setor_id')
      .select('CAST(j.id AS CHAR)', 'id')
      .addSelect('CAST(j.prestador_id AS CHAR)', 'prestador_id')
      .addSelect('p.nome', 'prestador_nome')
      .addSelect('s.nome', 'setor_nome')
      .addSelect("DATE_FORMAT(j.data_jornada, '%Y-%m-%d')", 'data_jornada')
      .addSelect('j.minutos_trabalhados', 'minutos_trabalhados')
      .addSelect('j.status', 'status');
    if (criador !== undefined) {
      query.andWhere('j.criada_por = :criador', { criador });
    } else {
      query.addSelect('CAST(j.valor_hora AS CHAR)', 'valor_hora')
        .addSelect('CAST(j.valor_calculado AS CHAR)', 'valor_calculado');
    }
    const linhas = await query
      .orderBy('j.data_jornada', 'DESC')
      .addOrderBy('j.id', 'DESC')
      .offset((dto.pagina - 1) * dto.limite)
      .limit(dto.limite + 1)
      .getRawMany<LinhaRelatorio>();
    // Um registro extra informa se existe próxima página sem outra consulta.
    return {
      pagina: dto.pagina,
      limite: dto.limite,
      tem_proxima: linhas.length > dto.limite,
      itens: linhas.slice(0, dto.limite).map((linha) => ({
        ...linha,
        horas_trabalhadas:
          linha.minutos_trabalhados === null
            ? null
            : horas(linha.minutos_trabalhados),
      })),
    };
  }

  async pendenciasRh() {
    const status = ['AGUARDANDO_AUTORIZACAO_REALIZACAO', 'REALIZACAO_REJEITADA', 'AGUARDANDO_CONFERENCIA', 'REJEITADO', 'AUTORIZADO'];
    const por_status = await this.banco.getRepository(Jornada).createQueryBuilder('j')
      .select('j.status', 'status').addSelect('CAST(COUNT(*) AS CHAR)', 'quantidade')
      .andWhere('j.excluida_em IS NULL').andWhere('j.status IN (:...status)', { status })
      .groupBy('j.status').getRawMany();
    return { por_status };
  }

  async distribuicoes(dto: FiltrosRelatorio) {
    const setores = this.consulta(dto)
      .leftJoin(Setor, 's', 's.id = j.setor_id')
      .select('CAST(j.setor_id AS CHAR)', 'id')
      .addSelect('s.nome', 'nome')
      .addSelect('CAST(COUNT(*) AS CHAR)', 'quantidade')
      .groupBy('j.setor_id').addGroupBy('s.nome')
      .orderBy('COUNT(*)', 'DESC').addOrderBy('s.nome', 'ASC');
    const mes = "DATE_FORMAT(j.data_jornada, '%Y-%m')";
    const meses = this.consulta(dto).select(mes, 'mes')
      .addSelect('CAST(COUNT(*) AS CHAR)', 'quantidade')
      .groupBy(mes).orderBy(mes, 'DESC');
    const [por_setor, por_mes] = await Promise.all([setores.getRawMany(), meses.getRawMany()]);
    return { por_setor, por_mes };
  }

  async totais(dto: FiltrosRelatorio) {
    const grupos = await this.consulta(dto)
      .select('j.status', 'status')
      .addSelect('CAST(COUNT(*) AS CHAR)', 'quantidade')
      .addSelect(
        'CAST(SUM(CASE WHEN j.valor_calculado IS NULL THEN 1 ELSE 0 END) AS CHAR)',
        'sem_calculo',
      )
      .addSelect(
        'CAST(COALESCE(SUM(j.minutos_trabalhados), 0) AS CHAR)',
        'minutos_trabalhados',
      )
      .addSelect(
        'CAST(COALESCE(SUM(j.valor_calculado), 0) AS CHAR)',
        'valor_calculado',
      )
      .groupBy('j.status')
      .getRawMany<GrupoTotal>();
    // SUM(DECIMAL) acontece no MySQL; BigInt preserva centavos na soma dos grupos.
    const por_status = STATUS_JORNADA.map((status) => {
      const grupo = grupos.find((item) => item.status === status);
      const minutos = grupo?.minutos_trabalhados ?? '0';
      return {
        status,
        quantidade: grupo?.quantidade ?? '0',
        sem_calculo: grupo?.sem_calculo ?? '0',
        minutos_trabalhados: minutos,
        horas_trabalhadas: horas(minutos),
        valor_calculado: dinheiro(centavos(grupo?.valor_calculado ?? '0.00')),
      };
    });
    const somar = (
      campo: 'quantidade' | 'sem_calculo' | 'minutos_trabalhados',
    ) =>
      por_status
        .reduce((soma, grupo) => soma + BigInt(grupo[campo]), 0n)
        .toString();
    const minutos = somar('minutos_trabalhados');
    return {
      geral: {
        quantidade: somar('quantidade'),
        sem_calculo: somar('sem_calculo'),
        minutos_trabalhados: minutos,
        horas_trabalhadas: horas(minutos),
        valor_calculado: dinheiro(
          por_status.reduce(
            (soma, grupo) => soma + centavos(grupo.valor_calculado),
            0n,
          ),
        ),
      },
      por_status,
    };
  }
}
