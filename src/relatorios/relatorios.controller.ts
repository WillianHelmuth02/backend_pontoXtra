import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import { Perfis } from '../auth/acesso.js';
import type { RequestAutenticada } from '../auth/acesso.js';
import { FiltrosRelatorioPipe, RelatorioQueryPipe } from './relatorios.validation.js';
import type { FiltrosRelatorio, RelatorioQueryDto } from './relatorios.validation.js';
import { RelatoriosService } from './relatorios.service.js';

@Perfis('ADMINISTRADOR')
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
  totais(@Query(new FiltrosRelatorioPipe()) dto: FiltrosRelatorio) {
    return this.relatorios.totais(dto);
  }
  @Perfis('RH')
  @Get('pendencias-rh')
  pendenciasRh() {
    return this.relatorios.pendenciasRh();
  }

  @Get('distribuicoes')
  distribuicoes(@Query(new FiltrosRelatorioPipe()) dto: FiltrosRelatorio) {
    return this.relatorios.distribuicoes(dto);
  }

  @Perfis('OPERACIONAL', 'RH', 'ADMINISTRADOR')
  @Get('minhas')
  minhas(@Query(new RelatorioQueryPipe()) dto: RelatorioQueryDto, @Req() req: RequestAutenticada) {
    return this.relatorios.jornadas(dto, req.usuario.id);
  }
}
