import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('setores')
export class Setor {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ type: 'varchar', length: 100, unique: true })
  nome!: string;

  @Column({ type: 'boolean', default: true })
  ativo!: boolean;
}
