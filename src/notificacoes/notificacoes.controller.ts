import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { RequestAutenticada } from '../auth/acesso.js';
import { NotificacoesService } from './notificacoes.service.js';

@Controller('notificacoes')
export class NotificacoesController {
  constructor(
    @Inject(NotificacoesService) private readonly service: NotificacoesService,
  ) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  listar(
    @Req() req: RequestAutenticada,
    @Query() query: Record<string, unknown>,
  ) {
    return this.service.listar(req.usuario.id, query);
  }
  @Patch(':id/lida')
  @HttpCode(204)
  ler(@Req() req: RequestAutenticada, @Param('id') id: string) {
    return this.service.ler(req.usuario.id, id);
  }
  @Post('dispositivo')
  @HttpCode(204)
  registrar(@Req() req: RequestAutenticada, @Body() body: unknown) {
    return this.service.registrar(req.usuario.id, body);
  }
  @Delete('dispositivo')
  @HttpCode(204)
  remover(@Req() req: RequestAutenticada, @Body() body: unknown) {
    return this.service.remover(req.usuario.id, body);
  }
}
