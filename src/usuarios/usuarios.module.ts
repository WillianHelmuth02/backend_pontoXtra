import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Usuario } from './usuario.entity.js';
import { UsuariosService } from './usuarios.service.js';
import { UsuariosController } from './usuarios.controller.js';
import { SenhasService } from '../auth/senhas.service.js';
import { SessoesService } from '../auth/sessoes.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Usuario])],
  controllers: [UsuariosController],
  providers: [UsuariosService, SenhasService, SessoesService],
  exports: [UsuariosService, SenhasService, SessoesService],
})
export class UsuariosModule {}
