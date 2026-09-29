import {
  HttpException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { UsuariosService } from '../usuarios/usuarios.service.js';
import { usuarioPublico } from '../usuarios/usuario.entity.js';
import type { LoginDto } from '../usuarios/usuarios.validation.js';
import { SenhasService } from './senhas.service.js';
import { SessoesService } from './sessoes.service.js';

@Injectable()
export class AuthService {
  private readonly duracao: number;
  private readonly tentativas = new Map<
    string,
    { quantidade: number; ate: number }
  >();
  constructor(
    @Inject(UsuariosService) private readonly usuarios: UsuariosService,
    @Inject(SenhasService) private readonly senhas: SenhasService,
    @Inject(SessoesService) private readonly sessoes: SessoesService,
    @Inject(ConfigService) config: ConfigService,
  ) {
    this.duracao = Number(config.get<string>('AUTH_TOKEN_TTL_SECONDS', '3600'));
    if (
      !Number.isInteger(this.duracao) ||
      this.duracao < 60 ||
      this.duracao > 86400
    )
      throw new Error('AUTH_TOKEN_TTL_SECONDS deve estar entre 60 e 86400.');
  }

  /** Janela de 15 minutos; conta antes de await para cobrir chamadas concorrentes. */
  private limitar(email: string, ip: string) {
    const agora = Date.now();
    for (const [chave, valor] of this.tentativas)
      if (valor.ate <= agora) this.tentativas.delete(chave);
    for (const [origem, limite] of [
      [`ip:${ip}`, 30],
      [`email:${email}`, 10],
    ] as const) {
      const chave = createHash('sha256').update(origem).digest('hex');
      const contador = this.tentativas.get(chave) ?? {
        quantidade: 0,
        ate: agora + 15 * 60 * 1000,
      };
      if (
        contador.quantidade >= limite ||
        (!this.tentativas.has(chave) && this.tentativas.size >= 10000)
      )
        throw new HttpException(
          'Muitas tentativas de login. Tente novamente mais tarde.',
          429,
        );
      contador.quantidade++;
      this.tentativas.set(chave, contador);
    }
  }

  async login(dto: LoginDto, ip: string) {
    this.limitar(dto.email, ip);
    const usuario = await this.usuarios.credenciais({ email: dto.email });
    const correta = await this.senhas.conferir(dto.senha, usuario?.senha_hash);
    if (!usuario || !usuario.ativo || !correta)
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    return {
      access_token: this.sessoes.criar(
        usuario.id,
        usuario.senha_hash,
        this.duracao,
      ),
      token_type: 'Bearer',
      expires_in: this.duracao,
      usuario: usuarioPublico(usuario),
    };
  }

  async autenticar(token: string) {
    const sessao = this.sessoes.buscar(token);
    // Lê perfil e situação atuais: não confia em headers ou claims enviados pelo cliente.
    const usuario = await this.usuarios.credenciais({ id: sessao.usuarioId });
    if (!usuario || !usuario.ativo || usuario.senha_hash !== sessao.senhaHash) {
      this.sessoes.revogarUsuario(sessao.usuarioId);
      throw new UnauthorizedException('Sessão inválida ou expirada.');
    }
    // Logout/expiração podem ocorrer enquanto a consulta ao banco está em andamento.
    this.sessoes.buscar(token);
    return usuarioPublico(usuario);
  }
  logout(token: string) {
    this.sessoes.revogar(token);
  }
}
