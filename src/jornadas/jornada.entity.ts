import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export const STATUS_JORNADA = [
  'EM_ANDAMENTO',
  'AGUARDANDO_CONFERENCIA',
  'AGUARDANDO_AUTORIZACAO',
  'AUTORIZADO',
  'REJEITADO',
  'PAGO',
  'CANCELADO',
  'AGUARDANDO_AUTORIZACAO_REALIZACAO',
  'AUTORIZADA_PARA_REALIZACAO',
  'REALIZACAO_REJEITADA',
] as const;
export type StatusJornada = (typeof STATUS_JORNADA)[number];

/** Mapeia a tabela existente; eventos são alterados somente pelas ações do service. */
@Entity('jornadas')
export class Jornada {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;
  @Column({ type: 'bigint', unsigned: true })
  prestador_id!: string;
  @Column({ type: 'bigint', unsigned: true })
  funcao_id!: string;
  @Column({ type: 'bigint', unsigned: true })
  setor_id!: string;
  // DATE é string YYYY-MM-DD, sem conversão de fuso horário.
  @Column({ type: 'date' })
  data_jornada!: string;
  @Column({ type: 'time', nullable: true })
  chegada_prevista!: string | null;
  @Column({ type: 'time', nullable: true })
  saida_prevista!: string | null;
  // Snapshot monetário: mudar a função depois não recalcula esta jornada.
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  valor_hora!: string;
  @Column({ type: 'datetime', nullable: true })
  entrada_em!: Date | null;
  @Column({ type: 'datetime', nullable: true })
  inicio_intervalo_em!: Date | null;
  @Column({ type: 'datetime', nullable: true })
  fim_intervalo_em!: Date | null;
  @Column({ type: 'datetime', nullable: true })
  saida_em!: Date | null;
  @Column({ type: 'int', unsigned: true, nullable: true })
  minutos_trabalhados!: number | null;
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  valor_calculado!: string | null;
  @Column({
    type: 'enum',
    enum: [...STATUS_JORNADA],
    default: 'AGUARDANDO_AUTORIZACAO_REALIZACAO',
  })
  status!: StatusJornada;
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  realizacao_decidida_por!: string | null;
  @Column({ type: 'datetime', nullable: true })
  realizacao_decidida_em!: Date | null;
  @Column({ type: 'varchar', length: 1000, nullable: true })
  justificativa_rejeicao_realizacao!: string | null;
  @Column({ type: 'boolean', default: false })
  legado_sem_aprovacao_previa!: boolean;
  @Column({ type: 'bigint', unsigned: true })
  criada_por!: string;
  @Column({ type: 'datetime', nullable: true })
  excluida_em!: Date | null;
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  excluida_por!: string | null;
  @Column({
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
    insert: false,
    update: false,
  })
  criada_em!: Date;
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  conferida_por!: string | null;
  @Column({ type: 'datetime', nullable: true })
  conferida_em!: Date | null;
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  decidida_por!: string | null;
  @Column({ type: 'datetime', nullable: true })
  decidida_em!: Date | null;
  @Column({ type: 'varchar', length: 1000, nullable: true })
  justificativa_rejeicao!: string | null;
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  paga_por!: string | null;
  @Column({ type: 'date', nullable: true })
  data_pagamento!: string | null;
  @Column({
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
    insert: false,
    update: false,
  })
  atualizado_em!: Date;
}
