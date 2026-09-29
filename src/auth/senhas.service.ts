import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Custo scrypt recomendado pela OWASP; salt independente para cada senha.
const N = 131072;
const R = 8;
const P = 1;
const FALSO = `scrypt$${N}$${R}$${P}$${'00'.repeat(16)}$${'00'.repeat(64)}`;

@Injectable()
export class SenhasService {
  private emExecucao = 0;

  private async derivar(senha: string, salt: Buffer): Promise<Buffer> {
    // Cada operação usa cerca de 128 MiB; limita concorrência sem fila ilimitada.
    if (this.emExecucao >= 2)
      throw new ServiceUnavailableException(
        'Autenticação ocupada. Tente novamente.',
      );
    this.emExecucao++;
    try {
      return await new Promise<Buffer>((resolve, reject) => {
        scrypt(
          senha,
          salt,
          64,
          { N, r: R, p: P, maxmem: 256 * 1024 * 1024 },
          (error, key) => {
            if (error) reject(error);
            else resolve(key);
          },
        );
      });
    } finally {
      this.emExecucao--;
    }
  }

  async gerar(senha: string): Promise<string> {
    const salt = randomBytes(16);
    const hash = await this.derivar(senha, salt);
    return `scrypt$${N}$${R}$${P}$${salt.toString('hex')}$${hash.toString('hex')}`;
  }

  async conferir(senha: string, hash?: string): Promise<boolean> {
    const valido =
      typeof hash === 'string' &&
      /^scrypt\$131072\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(hash);
    const partes = (valido ? hash : FALSO).split('$');
    // Usuário inexistente/inválido também paga o custo do hash, sem retorno precoce.
    const calculado = await this.derivar(senha, Buffer.from(partes[4], 'hex'));
    return timingSafeEqual(calculado, Buffer.from(partes[5], 'hex')) && valido;
  }
}
