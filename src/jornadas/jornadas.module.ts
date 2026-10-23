import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Jornada } from './jornada.entity.js';
import { HistoricoJornada } from './historico-jornada.entity.js';
import { Prestador } from '../prestadores/prestador.entity.js';
import { Funcao } from '../funcoes/funcao.entity.js';
import { Setor } from '../setores/setor.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { JornadasController } from './jornadas.controller.js';
import { JornadasService } from './jornadas.service.js';
import { LixeiraController } from './lixeira.controller.js';
import { LixeiraService } from './lixeira.service.js';

/** Registra os mapeamentos na conexão existente, sem sincronizar o schema. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Jornada,
      HistoricoJornada,
      Prestador,
      Funcao,
      Setor,
      Usuario,
    ]),
  ],
  // Registrar a rota estática /lixeira antes da rota dinâmica /:id.
  controllers: [LixeiraController, JornadasController],
  providers: [JornadasService, LixeiraService],
  exports: [JornadasService],
})
export class JornadasModule {}
