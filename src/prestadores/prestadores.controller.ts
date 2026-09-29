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
import { PrestadoresService } from './prestadores.service.js';
import { Perfis } from '../auth/acesso.js';
import {
  PrestadorBodyPipe,
  PrestadorIdPipe,
} from './prestadores.validation.js';
import type {
  AtualizarPrestadorDto,
  CriarPrestadorDto,
} from './prestadores.validation.js';

/**
 * RF03: cadastro e manutenção de prestadores. Pipes validam a entrada antes
 * de delegar ao service. Consultas exigem login; manutenção exige perfil RH.
 */
@Controller('prestadores')
export class PrestadoresController {
  constructor(
    @Inject(PrestadoresService)
    private readonly prestadores: PrestadoresService,
  ) {}

  /** POST /prestadores — nome e documento obrigatórios; retorna 201. */
  @Post()
  @Perfis('RH')
  criar(@Body(new PrestadorBodyPipe()) dto: CriarPrestadorDto) {
    return this.prestadores.criar(dto);
  }

  /** GET /prestadores — filtro opcional ?ativo=true ou ?ativo=false. */
  @Get()
  listar(
    @Query('ativo', new ParseBoolPipe({ optional: true })) ativo?: boolean,
  ) {
    return this.prestadores.listar(ativo);
  }

  /** GET /prestadores/:id — consulta inclusive prestadores inativos. */
  @Get(':id')
  buscar(@Param('id', PrestadorIdPipe) id: string) {
    return this.prestadores.buscar(id);
  }

  /** PATCH /prestadores/:id — edição parcial; permite reativar com ativo=true. */
  @Patch(':id')
  @Perfis('RH')
  atualizar(
    @Param('id', PrestadorIdPipe) id: string,
    @Body(new PrestadorBodyPipe(true)) dto: AtualizarPrestadorDto,
  ) {
    return this.prestadores.atualizar(id, dto);
  }

  /** PATCH /prestadores/:id/desativar — sem corpo e sem exclusão física. */
  @Patch(':id/desativar')
  @Perfis('RH')
  desativar(@Param('id', PrestadorIdPipe) id: string) {
    return this.prestadores.desativar(id);
  }
}
