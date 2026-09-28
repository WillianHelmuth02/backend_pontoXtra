import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Setor } from './setor.entity.js';
import { SetoresController } from './setores.controller.js';
import { SetoresService } from './setores.service.js';

/**
 * Reúne as dependências do cadastro de setores.
 * forFeature disponibiliza o Repository<Setor> para injeção no service,
 * usando a conexão configurada no AppModule. O service exportado pode ser
 * injetado por outros módulos que importarem SetoresModule.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Setor])],
  controllers: [SetoresController],
  providers: [SetoresService],
  exports: [SetoresService],
})
export class SetoresModule {}
