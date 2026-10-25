import { ConflictException } from '@nestjs/common';
import type { Jornada } from './jornada.entity.js';
import { calcularJornada, instante } from './jornadas.calculo.js';
import {
  exigirAprovacaoOuLegado,
  realizacaoAutorizada,
  semMarcacoes,
} from './jornadas.aprovacao.js';

export type EventoJornada =
  'ENTRADA' | 'INICIO_INTERVALO' | 'FIM_INTERVALO' | 'SAIDA';

/** Decide a alteração sem mutar o registro original, usado no histórico anterior. */
export function aplicarEvento(
  jornada: Jornada,
  evento: EventoJornada,
  agora: Date,
): Partial<Jornada> {
  const atual = instante(agora);
  if (evento === 'ENTRADA') {
    if (
      jornada.status !== 'AUTORIZADA_PARA_REALIZACAO' ||
      !realizacaoAutorizada(jornada) ||
      !semMarcacoes(jornada)
    )
      throw new ConflictException(
        'A entrada exige autorização prévia do ADM e ausência de marcações.',
      );
    if (atual < instante(jornada.realizacao_decidida_em))
      throw new ConflictException(
        'A entrada não pode anteceder a autorização de realização.',
      );
    return { entrada_em: agora, status: 'EM_ANDAMENTO' };
  }
  exigirAprovacaoOuLegado(jornada);
  if (jornada.status !== 'EM_ANDAMENTO' || jornada.saida_em !== null) {
    throw new ConflictException(
      'Jornada encerrada não aceita eventos operacionais.',
    );
  }
  if (
    (!jornada.entrada_em &&
      (jornada.inicio_intervalo_em || jornada.fim_intervalo_em)) ||
    (!jornada.inicio_intervalo_em && jornada.fim_intervalo_em)
  ) {
    throw new ConflictException('Jornada contém marcações fora de sequência.');
  }
  const entrada = instante(jornada.entrada_em);
  if (atual <= entrada)
    throw new ConflictException('O novo horário deve ser posterior à entrada.');
  if (evento === 'INICIO_INTERVALO') {
    if (jornada.inicio_intervalo_em)
      throw new ConflictException('Intervalo já iniciado.');
    return { inicio_intervalo_em: agora };
  }
  if (evento === 'FIM_INTERVALO') {
    if (jornada.fim_intervalo_em)
      throw new ConflictException('Intervalo já finalizado.');
    const inicio = instante(jornada.inicio_intervalo_em);
    if (inicio < entrada || atual <= inicio)
      throw new ConflictException(
        'Fim do intervalo deve ser posterior ao início.',
      );
    return { fim_intervalo_em: agora };
  }
  if (evento !== 'SAIDA')
    throw new ConflictException('Evento de jornada inválido.');
  if (jornada.inicio_intervalo_em && !jornada.fim_intervalo_em) {
    throw new ConflictException(
      'Finalize o intervalo antes de registrar a saída.',
    );
  }
  const totais = calcularJornada({
    entrada_em: jornada.entrada_em,
    inicio_intervalo_em: jornada.inicio_intervalo_em,
    fim_intervalo_em: jornada.fim_intervalo_em,
    saida_em: agora,
    valor_hora: jornada.valor_hora,
  });
  return { saida_em: agora, ...totais, status: 'AGUARDANDO_CONFERENCIA' };
}

/** Snapshot auditável sem entidades relacionadas ou dados de credenciais. */
export function snapshotEventos(jornada: Jornada): Record<string, unknown> {
  return {
    entrada_em: jornada.entrada_em?.toISOString() ?? null,
    inicio_intervalo_em: jornada.inicio_intervalo_em?.toISOString() ?? null,
    fim_intervalo_em: jornada.fim_intervalo_em?.toISOString() ?? null,
    saida_em: jornada.saida_em?.toISOString() ?? null,
    minutos_trabalhados: jornada.minutos_trabalhados,
    valor_hora: jornada.valor_hora,
    valor_calculado: jornada.valor_calculado,
    status: jornada.status,
  };
}
