import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export const PERFIS = ['OPERACIONAL', 'RH', 'ADMINISTRADOR'] as const;
export type Perfil = (typeof PERFIS)[number];

/** Mapeia usuarios sem alterar o schema. Senhas não integram consultas comuns. */
@Entity('usuarios')
export class Usuario {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;
  @Column({ type: 'varchar', length: 120 })
  nome!: string;
  @Column({ type: 'varchar', length: 180, unique: true })
  email!: string;
  @Column({ type: 'varchar', length: 255, select: false })
  senha_hash!: string;
  @Column({ type: 'enum', enum: [...PERFIS] })
  perfil!: Perfil;
  @Column({ type: 'boolean', default: true })
  ativo!: boolean;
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

/** Lista explícita também evita vazamento de hash após INSERT ou consulta de login. */
export function usuarioPublico(usuario: Usuario) {
  return {
    id: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    perfil: usuario.perfil,
    ativo: usuario.ativo,
    criado_em: usuario.criado_em,
    atualizado_em: usuario.atualizado_em,
  };
}
