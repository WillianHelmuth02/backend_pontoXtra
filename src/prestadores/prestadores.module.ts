import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Prestador } from './prestador.entity.js';
import { PrestadoresController } from './prestadores.controller.js';
import { PrestadoresService } from './prestadores.service.js';

/** Registra o repository na conexão existente e exporta o service para outros módulos. */
@Module({
  imports: [TypeOrmModule.forFeature([Prestador])],
  controllers: [PrestadoresController],
  providers: [PrestadoresService],
  exports: [PrestadoresService],
})
export class PrestadoresModule {}
