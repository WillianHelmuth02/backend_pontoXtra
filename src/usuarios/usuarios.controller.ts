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
  Req,
} from '@nestjs/common';
import { Perfis } from '../auth/acesso.js';
import type { RequestAutenticada } from '../auth/acesso.js';
import { UsuariosService } from './usuarios.service.js';
import { UsuarioBodyPipe, UsuarioIdPipe } from './usuarios.validation.js';
import type {
  AtualizarUsuarioDto,
  CriarUsuarioDto,
} from './usuarios.validation.js';

/** Gestão de contas reservada ao administrador; não há cadastro público. */
@Perfis('ADMINISTRADOR')
@Controller('usuarios')
export class UsuariosController {
  constructor(
    @Inject(UsuariosService) private readonly usuarios: UsuariosService,
  ) {}
  @Post()
  criar(@Body(new UsuarioBodyPipe()) dto: CriarUsuarioDto) {
    return this.usuarios.criar(dto);
  }
  @Get()
  listar(
    @Query('ativo', new ParseBoolPipe({ optional: true })) ativo?: boolean,
  ) {
    return this.usuarios.listar(ativo);
  }
  @Get(':id')
  buscar(@Param('id', UsuarioIdPipe) id: string) {
    return this.usuarios.buscar(id);
  }
  @Patch(':id')
  atualizar(
    @Param('id', UsuarioIdPipe) id: string,
    @Body(new UsuarioBodyPipe(true)) dto: AtualizarUsuarioDto,
    @Req() req: RequestAutenticada,
  ) {
    return this.usuarios.atualizar(id, dto, req.usuario.id);
  }
  @Patch(':id/desativar')
  desativar(
    @Param('id', UsuarioIdPipe) id: string,
    @Req() req: RequestAutenticada,
  ) {
    return this.usuarios.desativar(id, req.usuario.id);
  }
}
