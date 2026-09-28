import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Mapeia a tabela existente `setores` para objetos usados pelo TypeORM.
 * Os decorators descrevem as colunas; com synchronize desativado no AppModule,
 * este mapeamento não cria nem modifica a estrutura do banco.
 */
@Entity('setores')
export class Setor {
  // BIGINT UNSIGNED pode ultrapassar a precisão de number; a API usa string para o ID.
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  // A restrição UNIQUE no banco também considera os setores inativos.
  @Column({ type: 'varchar', length: 100, unique: true })
  nome!: string;

  // Desativar preserva o registro e os vínculos com jornadas existentes.
  @Column({ type: 'boolean', default: true })
  ativo!: boolean;
}
