import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Mapeia a tabela existente prestadores, definida em BD/pontoxtra.sql.
 * A sincronização de schema continua desativada no AppModule.
 */
@Entity('prestadores')
export class Prestador {
  // IDs BIGINT são strings para evitar perda de precisão no JavaScript e JSON.
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ type: 'varchar', length: 150 })
  nome!: string;

  // Segue o UNIQUE atual do banco, inclusive para prestadores inativos.
  @Column({ type: 'varchar', length: 30, unique: true })
  documento!: string;

  @Column({ type: 'varchar', length: 25, nullable: true })
  telefone!: string | null;

  @Column({ type: 'varchar', length: 180, nullable: true })
  email!: string | null;

  // Inativação preserva o prestador e seus vínculos com jornadas.
  @Column({ type: 'boolean', default: true })
  ativo!: boolean;

  // O MySQL preenche as datas. O repository não deve enviá-las em INSERT/UPDATE.
  @Column({
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
    insert: false,
    update: false,
  })
  criado_em!: Date;

  @Column({
    type: 'datetime',
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
    insert: false,
    update: false,
  })
  atualizado_em!: Date;
}
