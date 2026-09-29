import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service.js';
import { PUBLICA, PERFIS_PERMITIDOS } from './acesso.js';
import type { RequestAutenticada } from './acesso.js';
import type { Perfil } from '../usuarios/usuario.entity.js';

/** Guard global: toda rota exige login, exceto as marcadas explicitamente públicas. */
@Injectable()
export class AcessoGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const alvos = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLICA, alvos)) return true;
    const req = context.switchToHttp().getRequest<RequestAutenticada>();
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(
      req.headers.authorization ?? '',
    );
    if (!match)
      throw new UnauthorizedException('Informe um token Bearer válido.');
    req.token = match[1];
    req.usuario = await this.auth.autenticar(req.token);
    const perfis = this.reflector.getAllAndOverride<Perfil[]>(
      PERFIS_PERMITIDOS,
      alvos,
    );
    if (perfis && !perfis.includes(req.usuario.perfil))
      throw new ForbiddenException(
        'Seu perfil não tem permissão para esta operação.',
      );
    return true;
  }
}
