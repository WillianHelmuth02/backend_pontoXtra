import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseBoolPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { SetoresService } from './setores.service.js';
import { SetorBodyPipe, SetorIdPipe } from './setores.validation.js';
import type { AtualizarSetorDto, CriarSetorDto } from './setores.validation.js';

// RF04/RN02: integrar a autorização de RH quando o módulo de autenticação estiver disponível.
@Controller('setores')
export class SetoresController {
  constructor(
    @Inject(SetoresService) private readonly setores: SetoresService,
  ) {}

  @Post()
  criar(@Body(new SetorBodyPipe()) dto: CriarSetorDto) {
    return this.setores.criar(dto);
  }

  @Get()
  listar(
    @Query('ativo', new ParseBoolPipe({ optional: true })) ativo?: boolean,
  ) {
    return this.setores.listar(ativo);
  }

  @Get(':id')
  buscar(@Param('id', SetorIdPipe) id: string) {
    return this.setores.buscar(id);
  }

  @Patch(':id')
  atualizar(
    @Param('id', SetorIdPipe) id: string,
    @Body(new SetorBodyPipe(true)) dto: AtualizarSetorDto,
  ) {
    return this.setores.atualizar(id, dto);
  }

  @Patch(':id/desativar')
  desativar(@Param('id', SetorIdPipe) id: string) {
    return this.setores.desativar(id);
  }
}
