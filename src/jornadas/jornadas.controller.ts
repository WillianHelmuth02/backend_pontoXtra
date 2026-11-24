import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Perfis } from '../auth/acesso.js';
import type { RequestAutenticada } from '../auth/acesso.js';
import { JornadasService } from './jornadas.service.js';
import {
  CorrecaoBodyPipe,
  RejeicaoBodyPipe,
  PagamentoBodyPipe,
} from './jornadas.fluxo.validation.js';
import type {
  CorrecaoJornadaDto,
  RejeicaoDto,
  PagamentoDto,
} from './jornadas.fluxo.validation.js';
import {
  JornadaBodyPipe,
  EventoBodyPipe,
  JornadaIdPipe,
  JornadasQueryPipe,
} from './jornadas.validation.js';
import type {
  ConsultarJornadasDto,
  CriarJornadaDto,
} from './jornadas.validation.js';

/** Eventos têm ações próprias; horários e status não podem ser editados livremente. */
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
  @Patch(':id/entrada')
  @Perfis('OPERACIONAL')
  entrada(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new EventoBodyPipe()) _body: void,
  ) {
    return this.jornadas.registrarEvento(id, 'ENTRADA', req.usuario.id);
  }
  @Patch(':id/autorizar-realizacao')
  @Perfis('ADMINISTRADOR')
  autorizarRealizacao(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new EventoBodyPipe()) _body: void,
  ) {
    return this.jornadas.executarFluxo(
      id,
      { acao: 'AUTORIZACAO_REALIZACAO' },
      req.usuario.id,
    );
  }
  @Patch(':id/rejeitar-realizacao')
  @Perfis('ADMINISTRADOR')
  rejeitarRealizacao(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new RejeicaoBodyPipe()) dto: RejeicaoDto,
  ) {
    return this.jornadas.executarFluxo(
      id,
      { acao: 'REJEICAO_REALIZACAO', ...dto },
      req.usuario.id,
    );
  }
  @Patch(':id/inicio-intervalo')
  @Perfis('OPERACIONAL')
  inicioIntervalo(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new EventoBodyPipe()) _body: void,
  ) {
    return this.jornadas.registrarEvento(
      id,
      'INICIO_INTERVALO',
      req.usuario.id,
    );
  }
  @Patch(':id/fim-intervalo')
  @Perfis('OPERACIONAL')
  fimIntervalo(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new EventoBodyPipe()) _body: void,
  ) {
    return this.jornadas.registrarEvento(id, 'FIM_INTERVALO', req.usuario.id);
  }
  @Patch(':id/saida')
  @Perfis('OPERACIONAL')
  saida(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new EventoBodyPipe()) _body: void,
  ) {
    return this.jornadas.registrarEvento(id, 'SAIDA', req.usuario.id);
  }
  @Patch(':id/conferir')
  @Perfis('RH')
  conferir(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new EventoBodyPipe()) _body: void,
  ) {
    return this.jornadas.executarFluxo(
      id,
      { acao: 'CONFERENCIA' },
      req.usuario.id,
    );
  }
  /** Cancelamento: criador ou RH, motivo obrigatório e histórico preservado até eventual purga. */
  @Patch(':id/cancelar')
  @Perfis('OPERACIONAL', 'RH', 'ADMINISTRADOR')
  cancelar(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new RejeicaoBodyPipe()) dto: RejeicaoDto,
  ) {
    return this.jornadas.executarFluxo(
      id,
      { acao: 'CANCELAMENTO', ...dto },
      req.usuario.id,
    );
  }
  @Patch(':id/autorizar')
  @Perfis('ADMINISTRADOR')
  autorizar(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new EventoBodyPipe()) _body: void,
  ) {
    return this.jornadas.executarFluxo(
      id,
      { acao: 'AUTORIZACAO' },
      req.usuario.id,
    );
  }
  @Patch(':id/rejeitar')
  @Perfis('ADMINISTRADOR')
  rejeitar(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new RejeicaoBodyPipe()) dto: RejeicaoDto,
  ) {
    return this.jornadas.executarFluxo(
      id,
      { acao: 'REJEICAO', ...dto },
      req.usuario.id,
    );
  }
  @Patch(':id/corrigir')
  @Perfis('RH')
  corrigir(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new CorrecaoBodyPipe()) dto: CorrecaoJornadaDto,
  ) {
    return this.jornadas.executarFluxo(
      id,
      { acao: 'CORRECAO', dados: dto },
      req.usuario.id,
    );
  }
  @Patch(':id/pagar')
  @Perfis('RH')
  pagar(
    @Param('id', JornadaIdPipe) id: string,
    @Req() req: RequestAutenticada,
    @Body(new PagamentoBodyPipe()) dto: PagamentoDto,
  ) {
    return this.jornadas.executarFluxo(
      id,
      { acao: 'PAGAMENTO', ...dto },
      req.usuario.id,
    );
  }
  /** Todos os perfis autenticados consultam; filtros usam data de referência da jornada. */
  @Get()
  listar(@Query(new JornadasQueryPipe()) dto: ConsultarJornadasDto) {
    return this.jornadas.listar(dto);
  }
  @Get(':id')
  buscar(@Param('id', JornadaIdPipe) id: string) {
    return this.jornadas.detalhar(id);
  }
  @Get(':id/historico')
  historico(@Param('id', JornadaIdPipe) id: string) {
    return this.jornadas.historico(id);
  }
}
