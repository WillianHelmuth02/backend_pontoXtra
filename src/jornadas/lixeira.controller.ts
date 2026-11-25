import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { Perfis } from '../auth/acesso.js';
import type { RequestAutenticada } from '../auth/acesso.js';
import { JornadaIdPipe } from './jornadas.validation.js';
import { LoteJornadasPipe } from './lixeira.validation.js';
import type { LoteJornadasDto } from './lixeira.validation.js';
import { LixeiraService } from './lixeira.service.js';

@Controller('jornadas/lixeira')
@Perfis('OPERACIONAL', 'RH', 'ADMINISTRADOR')
export class LixeiraController {
  constructor(
    @Inject(LixeiraService) private readonly lixeira: LixeiraService,
  ) {}
  @Get()
  listar() {
    return this.lixeira.listar();
  }
  @Get(':id')
  detalhes(@Param('id', JornadaIdPipe) id: string) {
    return this.lixeira.detalhes(id);
  }
  @Post('enviar')
  enviar(
    @Body(new LoteJornadasPipe()) dto: LoteJornadasDto,
    @Req() req: RequestAutenticada,
  ) {
    return this.lixeira.operar(dto, 'EXCLUSAO', req.usuario.id);
  }
  @Post('restaurar')
  restaurar(
    @Body(new LoteJornadasPipe()) dto: LoteJornadasDto,
    @Req() req: RequestAutenticada,
  ) {
    return this.lixeira.operar(dto, 'RESTAURACAO', req.usuario.id);
  }
  @Delete()
  excluirDefinitivamente(
    @Body(new LoteJornadasPipe()) dto: LoteJornadasDto,
    @Req() req: RequestAutenticada,
  ) {
    return this.lixeira.operar(dto, 'EXCLUSAO_DEFINITIVA', req.usuario.id);
  }
}
