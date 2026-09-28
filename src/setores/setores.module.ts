import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Setor } from './setor.entity.js';
import { SetoresController } from './setores.controller.js';
import { SetoresService } from './setores.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Setor])],
  controllers: [SetoresController],
  providers: [SetoresService],
  exports: [SetoresService],
})
export class SetoresModule {}
