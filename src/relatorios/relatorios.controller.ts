import { Controller, Get, Inject, Query } from '@nestjs/common';
import { Perfis } from '../auth/acesso.js';
import { JornadasQueryPipe } from '../jornadas/jornadas.validation.js';
import type { ConsultarJornadasDto } from '../jornadas/jornadas.validation.js';
import { RelatorioQueryPipe } from './relatorios.validation.js';
import type { RelatorioQueryDto } from './relatorios.validation.js';
import { RelatoriosService } from './relatorios.service.js';

/** RF15/RF16: segue as permissões de leitura das jornadas, sem expor contatos/documentos. */
@Perfis('OPERACIONAL', 'RH', 'ADMINISTRADOR')
@Controller('relatorios')
export class RelatoriosController {
  constructor(
    @Inject(RelatoriosService) private readonly relatorios: RelatoriosService,
  ) {}
  @Get('jornadas')
  jornadas(@Query(new RelatorioQueryPipe()) dto: RelatorioQueryDto) {
    return this.relatorios.jornadas(dto);
  }
  @Get('totais')
  totais(@Query(new JornadasQueryPipe()) dto: ConsultarJornadasDto) {
    return this.relatorios.totais(dto);
  }
}
