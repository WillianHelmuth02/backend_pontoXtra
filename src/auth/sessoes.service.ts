import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';

export interface Sessao {
  usuarioId: string;
  senhaHash: string;
  expiraEm: number;
}

/** Sessões locais à instância: reiniciar encerra todas. Armazena só o digest do token. */
@Injectable()
export class SessoesService {
  private readonly sessoes = new Map<string, Sessao>();
  private chave(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }
  private limpar() {
    for (const [key, sessao] of this.sessoes)
      if (sessao.expiraEm <= Date.now()) this.sessoes.delete(key);
  }
  criar(usuarioId: string, senhaHash: string, segundos: number) {
    this.limpar();
    if (this.sessoes.size >= 10000)
      throw new ServiceUnavailableException(
        'Limite de sessões atingido. Tente mais tarde.',
      );
    const token = randomBytes(32).toString('base64url');
    this.sessoes.set(this.chave(token), {
      usuarioId,
      senhaHash,
      expiraEm: Date.now() + segundos * 1000,
    });
    return token;
  }
  buscar(token: string): Sessao {
    const sessao = this.sessoes.get(this.chave(token));
    if (!sessao || sessao.expiraEm <= Date.now()) {
      this.revogar(token);
      throw new UnauthorizedException('Sessão inválida ou expirada.');
    }
    return sessao;
  }
  revogar(token: string) {
    this.sessoes.delete(this.chave(token));
  }
  revogarUsuario(id: string) {
    for (const [key, sessao] of this.sessoes)
      if (sessao.usuarioId === id) this.sessoes.delete(key);
  }
}
