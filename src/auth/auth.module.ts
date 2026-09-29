import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { UsuariosModule } from '../usuarios/usuarios.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AcessoGuard } from './acesso.guard.js';

@Module({
  imports: [ConfigModule, UsuariosModule],
  controllers: [AuthController],
  providers: [AuthService, { provide: APP_GUARD, useClass: AcessoGuard }],
})
export class AuthModule {}
