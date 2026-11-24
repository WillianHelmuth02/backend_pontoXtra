import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Publica } from './acesso.js';
import type { RequestAutenticada } from './acesso.js';
import { AuthService } from './auth.service.js';
import { UsuariosService } from '../usuarios/usuarios.service.js';
import {
  ContaBodyPipe,
  LoginBodyPipe,
} from '../usuarios/usuarios.validation.js';
import type {
  AtualizarContaDto,
  LoginDto,
} from '../usuarios/usuarios.validation.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(UsuariosService) private readonly usuarios: UsuariosService,
  ) {}
  @Publica()
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  login(@Body(new LoginBodyPipe()) dto: LoginDto, @Req() req: Request) {
    return this.auth.login(
      dto,
      req.ip ?? req.socket.remoteAddress ?? 'desconhecido',
    );
  }
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: RequestAutenticada) {
    return req.usuario;
  }
  @Patch('me')
  @Header('Cache-Control', 'no-store')
  atualizarConta(
    @Req() req: RequestAutenticada,
    @Body(new ContaBodyPipe()) dto: AtualizarContaDto,
  ) {
    return this.usuarios.atualizarConta(req.usuario.id, dto);
  }
  @Post('logout')
  @HttpCode(204)
  logout(@Req() req: RequestAutenticada) {
    this.auth.logout(req.token);
  }
}
