import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Publica } from './acesso.js';
import type { RequestAutenticada } from './acesso.js';
import { AuthService } from './auth.service.js';
import { LoginBodyPipe } from '../usuarios/usuarios.validation.js';
import type { LoginDto } from '../usuarios/usuarios.validation.js';

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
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
  @Post('logout')
  @HttpCode(204)
  logout(@Req() req: RequestAutenticada) {
    this.auth.logout(req.token);
  }
}
