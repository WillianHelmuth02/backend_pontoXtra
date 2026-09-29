import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Perfis } from '../auth/acesso.js';
import type { RequestAutenticada } from '../auth/acesso.js';
import { JornadasService } from './jornadas.service.js';
import {
  JornadaBodyPipe,
  JornadaIdPipe,
  JornadasQueryPipe,
} from './jornadas.validation.js';
import type {
  ConsultarJornadasDto,
  CriarJornadaDto,
} from './jornadas.validation.js';

/** Nesta etapa há somente criação e leitura; eventos/status não são editáveis. */
@Controller('jornadas')
export class JornadasController {
  constructor(
    @Inject(JornadasService) private readonly jornadas: JornadasService,
  ) {}
  @Post()
  @Perfis('OPERACIONAL', 'RH')
  criar(
    @Body(new JornadaBodyPipe()) dto: CriarJornadaDto,
    @Req() req: RequestAutenticada,
  ) {
    return this.jornadas.criar(dto, req.usuario.id);
  }
  /** Todos os perfis autenticados consultam; filtros usam data de referência da jornada. */
  @Get()
  listar(@Query(new JornadasQueryPipe()) dto: ConsultarJornadasDto) {
    return this.jornadas.listar(dto);
  }
  @Get(':id')
  buscar(@Param('id', JornadaIdPipe) id: string) {
    return this.jornadas.buscar(id);
  }
  @Get(':id/historico')
  historico(@Param('id', JornadaIdPipe) id: string) {
    return this.jornadas.historico(id);
  }
}
