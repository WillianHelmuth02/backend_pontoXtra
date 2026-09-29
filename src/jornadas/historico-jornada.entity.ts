import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Histórico gerado pelo servidor; a API não oferece edição nem exclusão. */
@Entity('historico_jornada')
export class HistoricoJornada {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;
  @Column({ type: 'bigint', unsigned: true })
  jornada_id!: string;
  @Column({ type: 'bigint', unsigned: true })
  usuario_id!: string;
  @Column({ type: 'varchar', length: 50 })
  acao!: string;
  @Column({ type: 'varchar', length: 500, nullable: true })
  descricao!: string | null;
  @Column({ type: 'json', nullable: true })
  dados_anteriores!: Record<string, unknown> | null;
  @Column({ type: 'json', nullable: true })
  dados_novos!: Record<string, unknown> | null;
  @Column({
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
    insert: false,
    update: false,
  })
  criado_em!: Date;
}
