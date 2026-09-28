import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Mapeia a tabela existente `funcoes` para objetos usados pelo TypeORM.
 * Os decorators descrevem as colunas; com synchronize desativado no AppModule,
 * este mapeamento não cria nem modifica a estrutura do banco.
 */
@Entity('funcoes')
export class Funcao {
  // BIGINT UNSIGNED pode ultrapassar a precisão de number; a API usa string para o ID.
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  // A restrição UNIQUE no banco também considera as funções inativas.
  @Column({ type: 'varchar', length: 100, unique: true })
  nome!: string;

  // DECIMAL é mantido como string para preservar a representação monetária.
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  valor_hora!: string;

  // Desativar preserva o registro e os vínculos com jornadas existentes.
  @Column({ type: 'boolean', default: true })
  ativo!: boolean;
}
