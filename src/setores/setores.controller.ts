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
import { Perfis } from '../auth/acesso.js';
import { SetorBodyPipe, SetorIdPipe } from './setores.validation.js';
import type { AtualizarSetorDto, CriarSetorDto } from './setores.validation.js';

/**
 * Expõe as rotas HTTP de /setores e delega a persistência ao service.
 * Os pipes validam os parâmetros e o corpo antes de executar cada método.
 * RF04/RN02: consultas exigem login e manutenção exige perfil RH pelo guard global.
 */
@Controller('setores')
export class SetoresController {
  constructor(
    @Inject(SetoresService) private readonly setores: SetoresService,
  ) {}

  /** POST /setores — recebe { nome } e retorna o setor criado com status 201. */
  @Post()
  @Perfis('RH')
  criar(@Body(new SetorBodyPipe()) dto: CriarSetorDto) {
    return this.setores.criar(dto);
  }

  /**
   * GET /setores — sem filtro, inclui ativos e inativos.
   * ParseBoolPipe converte ?ativo=true ou ?ativo=false em boolean;
   * outros valores são rejeitados com 400. O parâmetro é opcional.
   */
  @Get()
  listar(
    @Query('ativo', new ParseBoolPipe({ optional: true })) ativo?: boolean,
  ) {
    return this.setores.listar(ativo);
  }

  /** GET /setores/:id — valida o ID e consulta inclusive setores inativos. */
  @Get(':id')
  buscar(@Param('id', SetorIdPipe) id: string) {
    return this.setores.buscar(id);
  }

  /**
   * PATCH /setores/:id — recebe nome e/ou ativo e retorna o setor atualizado.
   * O modo parcial do pipe permite omitir campos, mas não enviar um objeto vazio.
   */
  @Patch(':id')
  @Perfis('RH')
  atualizar(
    @Param('id', SetorIdPipe) id: string,
    @Body(new SetorBodyPipe(true)) dto: AtualizarSetorDto,
  ) {
    return this.setores.atualizar(id, dto);
  }

  /** PATCH /setores/:id/desativar — desativa pelo ID, sem precisar de corpo. */
  @Patch(':id/desativar')
  @Perfis('RH')
  desativar(@Param('id', SetorIdPipe) id: string) {
    return this.setores.desativar(id);
  }
}
