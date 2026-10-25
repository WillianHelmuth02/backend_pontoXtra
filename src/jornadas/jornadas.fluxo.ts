import { ConflictException } from '@nestjs/common';
import { Jornada } from './jornada.entity.js';
import { calcularJornada, instante } from './jornadas.calculo.js';
import { snapshotEventos } from './jornadas.eventos.js';
import type { CorrecaoJornadaDto } from './jornadas.fluxo.validation.js';
import {
  ESTADOS_ANTES_ENTRADA,
  exigirAprovacaoOuLegado,
  semMarcacoes,
} from './jornadas.aprovacao.js';

export type ComandoFluxo =
  | { acao: 'AUTORIZACAO_REALIZACAO' }
  | { acao: 'REJEICAO_REALIZACAO'; justificativa: string }
  | { acao: 'CANCELAMENTO'; justificativa: string }
  | { acao: 'CONFERENCIA' }
  | { acao: 'AUTORIZACAO' }
  | { acao: 'REJEICAO'; justificativa: string }
  | { acao: 'PAGAMENTO'; data_pagamento: string }
  | { acao: 'CORRECAO'; dados: CorrecaoJornadaDto };

/** Valida os resultados existentes; conferência/decisão não corrigem valores em silêncio. */
function conferirTotais(jornada: Jornada) {
  const esperado = calcularJornada(jornada);
  if (
    jornada.minutos_trabalhados !== esperado.minutos_trabalhados ||
    jornada.valor_calculado !== esperado.valor_calculado
  )
    throw new ConflictException(
      'Cálculo divergente. Corrija a jornada antes de prosseguir.',
    );
}

/** RN13–RN19: transições explícitas, sem mutar a entidade usada no histórico anterior. */
export function aplicarFluxo(
  jornada: Jornada,
  comando: ComandoFluxo,
  autorId: string,
  agora: Date,
): Partial<Jornada> {
  instante(agora);
  if (
    comando.acao === 'AUTORIZACAO_REALIZACAO' ||
    comando.acao === 'REJEICAO_REALIZACAO'
  ) {
    if (
      jornada.status !== 'AGUARDANDO_AUTORIZACAO_REALIZACAO' ||
      !semMarcacoes(jornada) ||
      jornada.realizacao_decidida_por ||
      jornada.realizacao_decidida_em ||
      jornada.justificativa_rejeicao_realizacao
    )
      throw new ConflictException(
        'A decisão inicial exige jornada pendente e sem marcações ou decisão anterior.',
      );
    return {
      status:
        comando.acao === 'AUTORIZACAO_REALIZACAO'
          ? 'AUTORIZADA_PARA_REALIZACAO'
          : 'REALIZACAO_REJEITADA',
      realizacao_decidida_por: autorId,
      realizacao_decidida_em: agora,
      justificativa_rejeicao_realizacao:
        comando.acao === 'REJEICAO_REALIZACAO' ? comando.justificativa : null,
    };
  }
  // Cancelamento não apaga a jornada nem o histórico. Só se admite antes de
  // qualquer marcação, inclusive em linhas inconsistentes importadas externamente.
  if (comando.acao === 'CANCELAMENTO') {
    if (
      !ESTADOS_ANTES_ENTRADA.includes(jornada.status) ||
      jornada.entrada_em ||
      jornada.inicio_intervalo_em ||
      jornada.fim_intervalo_em ||
      jornada.saida_em
    )
      throw new ConflictException(
        'Somente jornadas anteriores à entrada e sem marcações podem ser canceladas.',
      );
    return { status: 'CANCELADO' };
  }
  exigirAprovacaoOuLegado(jornada);
  if (comando.acao === 'CORRECAO') {
    if (!['AGUARDANDO_CONFERENCIA', 'REJEITADO'].includes(jornada.status))
      throw new ConflictException(
        'Correção exige jornada aguardando conferência ou rejeitada.',
      );
    const corrigida = Object.assign(new Jornada(), jornada, comando.dados);
    if (
      !jornada.legado_sem_aprovacao_previa &&
      instante(corrigida.entrada_em) < instante(jornada.realizacao_decidida_em)
    )
      throw new ConflictException(
        'A entrada corrigida não pode anteceder a autorização de realização.',
      );
    const totais = calcularJornada(corrigida);
    // Metadados da rodada anterior ficam no histórico, não como aprovação da versão corrigida.
    const alteracoes: Partial<Jornada> = {
      ...comando.dados,
      ...totais,
      status: 'AGUARDANDO_CONFERENCIA',
      conferida_por: null,
      conferida_em: null,
      decidida_por: null,
      decidida_em: null,
      justificativa_rejeicao: null,
      paga_por: null,
      data_pagamento: null,
    };
    const nova = Object.assign(new Jornada(), jornada, alteracoes);
    if (
      JSON.stringify(snapshotFluxo(jornada)) ===
      JSON.stringify(snapshotFluxo(nova))
    ) {
      throw new ConflictException('Correção não altera os dados da jornada.');
    }
    return alteracoes;
  }
  const exigido =
    comando.acao === 'CONFERENCIA'
      ? 'AGUARDANDO_CONFERENCIA'
      : comando.acao === 'PAGAMENTO'
        ? 'AUTORIZADO'
        : 'AGUARDANDO_AUTORIZACAO';
  if (jornada.status !== exigido)
    throw new ConflictException(`Esta operação exige status ${exigido}.`);
  conferirTotais(jornada);
  if (comando.acao === 'CONFERENCIA')
    return {
      status: 'AGUARDANDO_AUTORIZACAO',
      conferida_por: autorId,
      conferida_em: agora,
    };
  if (!jornada.conferida_por || !jornada.conferida_em)
    throw new ConflictException('Jornada não possui conferência registrada.');
  if (comando.acao === 'AUTORIZACAO')
    return {
      status: 'AUTORIZADO',
      decidida_por: autorId,
      decidida_em: agora,
      justificativa_rejeicao: null,
    };
  if (comando.acao === 'REJEICAO')
    return {
      status: 'REJEITADO',
      decidida_por: autorId,
      decidida_em: agora,
      justificativa_rejeicao: comando.justificativa,
    };
  if (!jornada.decidida_por || !jornada.decidida_em)
    throw new ConflictException('Jornada não possui autorização registrada.');
  // Apenas registra quitação; não executa transferência bancária.
  return {
    status: 'PAGO',
    paga_por: autorId,
    data_pagamento: comando.data_pagamento,
  };
}

export function snapshotFluxo(jornada: Jornada): Record<string, unknown> {
  return {
    ...snapshotEventos(jornada),
    data_jornada: jornada.data_jornada,
    realizacao_decidida_por: jornada.realizacao_decidida_por,
    realizacao_decidida_em:
      jornada.realizacao_decidida_em?.toISOString() ?? null,
    justificativa_rejeicao_realizacao:
      jornada.justificativa_rejeicao_realizacao,
    legado_sem_aprovacao_previa: jornada.legado_sem_aprovacao_previa,
    conferida_por: jornada.conferida_por,
    conferida_em: jornada.conferida_em?.toISOString() ?? null,
    decidida_por: jornada.decidida_por,
    decidida_em: jornada.decidida_em?.toISOString() ?? null,
    justificativa_rejeicao: jornada.justificativa_rejeicao,
    paga_por: jornada.paga_por,
    data_pagamento: jornada.data_pagamento,
  };
}
