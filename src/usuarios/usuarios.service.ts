import {
  ConflictException,
  Injectable,
  NotFoundException,
  Inject,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Usuario, usuarioPublico } from './usuario.entity.js';
import type {
  CriarUsuarioDto,
  AtualizarUsuarioDto,
} from './usuarios.validation.js';
import { SenhasService } from '../auth/senhas.service.js';
import { SessoesService } from '../auth/sessoes.service.js';

@Injectable()
export class UsuariosService {
  constructor(
    @InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>,
    @Inject(SenhasService) private readonly senhas: SenhasService,
    @Inject(SessoesService) private readonly sessoes: SessoesService,
  ) {}

  async listar(ativo?: boolean) {
    return (
      await this.usuarios.find({
        where: ativo === undefined ? {} : { ativo },
        order: { nome: 'ASC', id: 'ASC' },
      })
    ).map(usuarioPublico);
  }
  async buscar(id: string) {
    const usuario = await this.usuarios.findOneBy({ id });
    if (!usuario) throw new NotFoundException('Usuário não encontrado.');
    return usuarioPublico(usuario);
  }
  /** Único caminho interno que seleciona o hash; nunca retornado diretamente por HTTP. */
  credenciais(where: { email: string } | { id: string }) {
    return this.usuarios.findOne({
      where,
      select: {
        id: true,
        nome: true,
        email: true,
        senha_hash: true,
        perfil: true,
        ativo: true,
        criado_em: true,
        atualizado_em: true,
      },
    });
  }
  async criar(dto: CriarUsuarioDto) {
    const senha_hash = await this.senhas.gerar(dto.senha);
    let salvo: Usuario;
    try {
      salvo = await this.usuarios.save(
        this.usuarios.create({
          nome: dto.nome,
          email: dto.email,
          perfil: dto.perfil,
          senha_hash,
          ativo: true,
        }),
      );
    } catch (error) {
      this.tratarErro(error);
    }
    return this.buscar(salvo.id);
  }
  async atualizar(id: string, dto: AtualizarUsuarioDto, autorId: string) {
    await this.buscar(id);
    // Impede que o administrador remova o próprio acesso por acidente.
    if (
      id === autorId &&
      (dto.ativo === false ||
        (dto.perfil !== undefined && dto.perfil !== 'ADMINISTRADOR'))
    ) {
      throw new ConflictException(
        'Não é permitido desativar ou remover o próprio perfil de administrador.',
      );
    }
    const { senha, ...campos } = dto;
    const dados: Partial<Usuario> = { ...campos };
    if (senha !== undefined) dados.senha_hash = await this.senhas.gerar(senha);
    try {
      await this.usuarios.update(id, dados);
    } catch (error) {
      this.tratarErro(error);
    }
    // Impede reutilizar sessões anteriores, inclusive após desativar e reativar.
    if (
      senha !== undefined ||
      dto.ativo !== undefined ||
      dto.perfil !== undefined ||
      dto.email !== undefined
    )
      this.sessoes.revogarUsuario(id);
    return this.buscar(id);
  }
  desativar(id: string, autorId: string) {
    return this.atualizar(id, { ativo: false }, autorId);
  }
  private tratarErro(error: unknown): never {
    if (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string }).code === 'ER_DUP_ENTRY'
    )
      throw new ConflictException(
        'Já existe um usuário com esse e-mail, inclusive entre os inativos.',
      );
    throw error;
  }
}
