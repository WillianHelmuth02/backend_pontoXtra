import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Funcao } from './funcao.entity.js';
import { FuncoesController } from './funcoes.controller.js';
import { FuncoesService } from './funcoes.service.js';

/**
 * Reúne as dependências do cadastro de funções.
 * forFeature disponibiliza o Repository<Funcao> para injeção no service,
 * usando a conexão configurada no AppModule. O service exportado pode ser
 * injetado por outros módulos que importarem FuncoesModule.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Funcao])],
  controllers: [FuncoesController],
  providers: [FuncoesService],
  exports: [FuncoesService],
})
export class FuncoesModule {}
