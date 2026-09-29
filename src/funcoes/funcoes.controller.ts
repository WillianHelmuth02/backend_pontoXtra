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
import { FuncoesService } from './funcoes.service.js';
import { Perfis } from '../auth/acesso.js';
import { FuncaoBodyPipe, FuncaoIdPipe } from './funcoes.validation.js';
import type {
  AtualizarFuncaoDto,
  CriarFuncaoDto,
} from './funcoes.validation.js';

/**
 * Expõe as rotas HTTP de /funcoes e delega a persistência ao service.
 * Os pipes validam os parâmetros e o corpo antes de executar cada método.
 * RF04/RN02: consultas exigem login e manutenção exige perfil RH pelo guard global.
 */
@Controller('funcoes')
export class FuncoesController {
  constructor(
    @Inject(FuncoesService) private readonly funcoes: FuncoesService,
  ) {}

  /** POST /funcoes — recebe { nome, valor_hora } e retorna a função criada (201). */
  @Post()
  @Perfis('RH')
  criar(@Body(new FuncaoBodyPipe()) dto: CriarFuncaoDto) {
    return this.funcoes.criar(dto);
  }

  /**
   * GET /funcoes — sem filtro, inclui funções ativas e inativas.
   * ParseBoolPipe converte ?ativo=true ou ?ativo=false em boolean;
   * outros valores são rejeitados com 400. O parâmetro é opcional.
   */
  @Get()
  listar(
    @Query('ativo', new ParseBoolPipe({ optional: true })) ativo?: boolean,
  ) {
    return this.funcoes.listar(ativo);
  }

  /** GET /funcoes/:id — valida o ID e consulta inclusive funções inativas. */
  @Get(':id')
  buscar(@Param('id', FuncaoIdPipe) id: string) {
    return this.funcoes.buscar(id);
  }

  /**
   * PATCH /funcoes/:id — edita nome, valor_hora e/ou ativo e retorna a função.
   * O modo parcial do pipe permite omitir campos, mas não enviar um objeto vazio.
   */
  @Patch(':id')
  @Perfis('RH')
  atualizar(
    @Param('id', FuncaoIdPipe) id: string,
    @Body(new FuncaoBodyPipe(true)) dto: AtualizarFuncaoDto,
  ) {
    return this.funcoes.atualizar(id, dto);
  }

  /** PATCH /funcoes/:id/desativar — desativa pelo ID, sem precisar de corpo. */
  @Patch(':id/desativar')
  @Perfis('RH')
  desativar(@Param('id', FuncaoIdPipe) id: string) {
    return this.funcoes.desativar(id);
  }
}
