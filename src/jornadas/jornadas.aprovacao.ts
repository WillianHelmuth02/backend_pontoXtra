import { ConflictException } from '@nestjs/common';
import type { Jornada } from './jornada.entity.js';

export const ESTADOS_ANTES_ENTRADA = [
  'AGUARDANDO_AUTORIZACAO_REALIZACAO',
  'AUTORIZADA_PARA_REALIZACAO',
  'REALIZACAO_REJEITADA',
  'EM_ANDAMENTO',
];
export const ESTADOS_ABERTOS = [
  'AGUARDANDO_AUTORIZACAO_REALIZACAO',
  'AUTORIZADA_PARA_REALIZACAO',
  'EM_ANDAMENTO',
] as const;
export function semMarcacoes(j: Jornada) {
  return (
    !j.entrada_em &&
    !j.inicio_intervalo_em &&
    !j.fim_intervalo_em &&
    !j.saida_em
  );
}
export function realizacaoAutorizada(j: Jornada) {
  return (
    !!j.realizacao_decidida_por &&
    j.realizacao_decidida_em instanceof Date &&
    Number.isFinite(j.realizacao_decidida_em.getTime()) &&
    !j.justificativa_rejeicao_realizacao
  );
}
export function exigirAprovacaoOuLegado(j: Jornada) {
  if (
    !realizacaoAutorizada(j) &&
    !(j.legado_sem_aprovacao_previa === true && j.entrada_em)
  )
    throw new ConflictException(
      'A jornada não possui autorização de realização nem identificação de legado iniciado.',
    );
}
