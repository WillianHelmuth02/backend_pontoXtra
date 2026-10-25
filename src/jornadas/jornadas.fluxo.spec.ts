import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { AcessoGuard } from '../auth/acesso.guard.js';
import { AuthService } from '../auth/auth.service.js';
import { JornadasController } from './jornadas.controller.js';
import { JornadasService } from './jornadas.service.js';
import { Jornada, STATUS_JORNADA } from './jornada.entity.js';
import type { StatusJornada } from './jornada.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { HistoricoJornada } from './historico-jornada.entity.js';
import { ESTADOS_ANTES_ENTRADA } from './jornadas.aprovacao.js';

// Guard, HTTP e service reais, com persistência simulada. Não valida rollback MySQL.
describe('Conferência, decisão, correção e pagamento', () => {
  let app: INestApplication;
  let linha: Jornada;
  let perfil: string;
  const agora = new Date('2026-09-29T12:00:00Z');
  const auth = { autenticar: vi.fn() };
  const repo = { update: vi.fn(), findOneByOrFail: vi.fn() };
  const historico = { create: vi.fn(), save: vi.fn() };
  const manager = {
    find: vi.fn().mockResolvedValue([]),
    findOne: vi.fn(),
    query: vi.fn(),
    getRepository: vi.fn(),
  };
  const banco = { transaction: vi.fn(), getRepository: vi.fn() };
  const rotas = ['conferir', 'autorizar', 'rejeitar', 'corrigir', 'pagar'];
  const token = 't'.repeat(43);
  const http = () => request(app.getHttpServer());
  const patch = (rota: string) =>
    http().patch(`/jornadas/1/${rota}`).auth(token, { type: 'bearer' });
  const body = (rota: string) =>
    rota === 'rejeitar'
      ? { justificativa: 'Horário incorreto' }
      : rota === 'corrigir'
        ? { valor_hora: '30.00' }
        : rota === 'pagar'
          ? { data_pagamento: '2026-09-29' }
          : {};
  const preparar = (status: StatusJornada) => {
    linha.status = status;
    if (
      ['AGUARDANDO_AUTORIZACAO', 'AUTORIZADO', 'REJEITADO', 'PAGO'].includes(
        status,
      )
    ) {
      linha.conferida_por = '7';
      linha.conferida_em = agora;
    }
    if (['AUTORIZADO', 'REJEITADO', 'PAGO'].includes(status)) {
      linha.decidida_por = '8';
      linha.decidida_em = agora;
    }
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [JornadasController],
      providers: [
        JornadasService,
        { provide: DataSource, useValue: banco },
        { provide: AuthService, useValue: auth },
        { provide: APP_GUARD, useClass: AcessoGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useLogger(false);
    await app.init();
  });
  beforeEach(() => {
    vi.resetAllMocks();
    manager.find.mockResolvedValue([]);
    perfil = 'RH';
    linha = Object.assign(new Jornada(), {
      id: '1',
      prestador_id: '1',
      funcao_id: '2',
      setor_id: '3',
      data_jornada: '2026-09-28',
      entrada_em: new Date('2026-09-28T08:00:00Z'),
      saida_em: new Date('2026-09-28T16:00:00Z'),
      inicio_intervalo_em: null,
      fim_intervalo_em: null,
      minutos_trabalhados: 480,
      valor_hora: '25.50',
      valor_calculado: '204.00',
      status: 'AGUARDANDO_CONFERENCIA',
      realizacao_decidida_por: '9',
      realizacao_decidida_em: new Date('2026-09-27T07:00:00Z'),
      justificativa_rejeicao_realizacao: null,
      legado_sem_aprovacao_previa: false,
      conferida_por: null,
      conferida_em: null,
      decidida_por: null,
      decidida_em: null,
      justificativa_rejeicao: null,
      paga_por: null,
      data_pagamento: null,
    });
    auth.autenticar.mockImplementation(() =>
      Promise.resolve({
        id: perfil === 'ADMINISTRADOR' ? '8' : '7',
        perfil,
        ativo: true,
      }),
    );
    manager.findOne.mockImplementation((entity: unknown) =>
      Promise.resolve(
        entity === Usuario ? { id: '7', perfil, ativo: true } : linha,
      ),
    );
    manager.query.mockResolvedValue([{ agora }]);
    manager.getRepository.mockImplementation((entity: unknown) =>
      entity === Jornada ? repo : historico,
    );
    banco.transaction.mockImplementation(
      (callback: (m: typeof manager) => Promise<unknown>) => callback(manager),
    );
    repo.update.mockImplementation((_id: string, dados: Partial<Jornada>) => {
      linha = Object.assign(new Jornada(), linha, dados);
      return Promise.resolve({ affected: 1 });
    });
    repo.findOneByOrFail.mockImplementation(() => Promise.resolve(linha));
    historico.create.mockImplementation((value: unknown) => value);
    historico.save.mockResolvedValue({ id: '1' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('RH cancela sem marcações, preservando autor, motivo e estado anterior no histórico', async () => {
    Object.assign(linha, {
      status: 'EM_ANDAMENTO',
      entrada_em: null,
      saida_em: null,
      minutos_trabalhados: null,
      valor_calculado: null,
    });
    await patch('cancelar')
      .send({ justificativa: '  Cadastro em duplicidade  ' })
      .expect(200);
    expect(linha.status).toBe('CANCELADO');
    expect(historico.save).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: 'CANCELAMENTO',
        usuario_id: '7',
        dados_anteriores: expect.objectContaining({ status: 'EM_ANDAMENTO' }),
        dados_novos: expect.objectContaining({
          status: 'CANCELADO',
          justificativa_cancelamento: 'Cadastro em duplicidade',
        }),
      }),
    );
    expect(manager.findOne).toHaveBeenCalledWith(
      Jornada,
      expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
    );
    await patch('cancelar').send({ justificativa: 'Repetir' }).expect(409);
    expect(historico.save).toHaveBeenCalledOnce();
  });
  it('cancelamento exige autenticação antes de executar qualquer transação', async () => {
    await http()
      .patch('/jornadas/1/cancelar')
      .send({ justificativa: 'Motivo' })
      .expect(401);
    expect(banco.transaction).not.toHaveBeenCalled();
  });
  it.each(['OPERACIONAL', 'ADMINISTRADOR'])(
    '%s não exclui jornada de outro criador',
    async (outro) => {
      perfil = outro;
      Object.assign(linha, {
        criada_por: '99',
        status: 'EM_ANDAMENTO',
        entrada_em: null,
        saida_em: null,
      });
      await patch('cancelar').send({ justificativa: 'Motivo' }).expect(403);
      expect(repo.update).not.toHaveBeenCalled();
      expect(historico.save).not.toHaveBeenCalled();
    },
  );
  it.each(['OPERACIONAL', 'ADMINISTRADOR'])(
    '%s exclui a própria jornada sem marcações e preserva auditoria',
    async (outro) => {
      perfil = outro;
      const autorId = outro === 'ADMINISTRADOR' ? '8' : '7';
      Object.assign(linha, {
        criada_por: autorId,
        status: 'EM_ANDAMENTO',
        entrada_em: null,
        saida_em: null,
      });
      await patch('cancelar')
        .send({ justificativa: 'Criada por engano' })
        .expect(200);
      expect(linha).toMatchObject({ status: 'CANCELADO', criada_por: autorId });
      expect(historico.save).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'CANCELAMENTO',
          usuario_id: autorId,
          dados_anteriores: expect.objectContaining({ status: 'EM_ANDAMENTO' }),
          dados_novos: expect.objectContaining({
            status: 'CANCELADO',
            justificativa_cancelamento: 'Criada por engano',
          }),
        }),
      );
      await patch('cancelar').send({ justificativa: 'Repetir' }).expect(409);
      expect(historico.save).toHaveBeenCalledOnce();
    },
  );
  it('RH mantém cancelamento de jornada criada por outro usuário', async () => {
    Object.assign(linha, {
      criada_por: '99',
      status: 'EM_ANDAMENTO',
      entrada_em: null,
      saida_em: null,
    });
    await patch('cancelar')
      .send({ justificativa: 'Cadastro incorreto' })
      .expect(200);
    expect(linha.criada_por).toBe('99');
  });
  it('exclusão revalida usuário ativo dentro da transação', async () => {
    perfil = 'OPERACIONAL';
    Object.assign(linha, {
      criada_por: '7',
      status: 'EM_ANDAMENTO',
      entrada_em: null,
      saida_em: null,
    });
    manager.findOne.mockResolvedValueOnce({ id: '7', perfil, ativo: false });
    await patch('cancelar').send({ justificativa: 'Motivo' }).expect(403);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('criador não exclui jornada que recebeu entrada antes da aquisição do lock', async () => {
    perfil = 'OPERACIONAL';
    linha.criada_por = '7';
    linha.status = 'EM_ANDAMENTO';
    await patch('cancelar').send({ justificativa: 'Motivo' }).expect(409);
    expect(repo.update).not.toHaveBeenCalled();
    expect(historico.save).not.toHaveBeenCalled();
  });
  it.each(
    STATUS_JORNADA.filter((status) => !ESTADOS_ANTES_ENTRADA.includes(status)),
  )(
    'criador não exclui jornada no status %s mesmo sem horários',
    async (status) => {
      perfil = 'OPERACIONAL';
      Object.assign(linha, {
        criada_por: '7',
        status,
        entrada_em: null,
        saida_em: null,
      });
      await patch('cancelar').send({ justificativa: 'Motivo' }).expect(409);
      expect(repo.update).not.toHaveBeenCalled();
    },
  );
  it('criador não pode forjar autoria no corpo da exclusão', async () => {
    perfil = 'OPERACIONAL';
    await patch('cancelar')
      .send({ justificativa: 'Motivo', criada_por: '7' })
      .expect(400);
    expect(banco.transaction).not.toHaveBeenCalled();
  });
  it.each([
    'entrada_em',
    'inicio_intervalo_em',
    'fim_intervalo_em',
    'saida_em',
  ] as const)('cancelamento recusa marcação %s', async (campo) => {
    Object.assign(linha, {
      status: 'EM_ANDAMENTO',
      entrada_em: null,
      saida_em: null,
      [campo]: agora,
    });
    await patch('cancelar').send({ justificativa: 'Motivo' }).expect(409);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it.each(
    STATUS_JORNADA.filter((status) => !ESTADOS_ANTES_ENTRADA.includes(status)),
  )('cancelamento recusa status %s', async (status) => {
    Object.assign(linha, { status, entrada_em: null, saida_em: null });
    await patch('cancelar').send({ justificativa: 'Motivo' }).expect(409);
  });
  it.each([
    {},
    { justificativa: '' },
    { justificativa: 'x'.repeat(1001) },
    { justificativa: 'Motivo', status: 'CANCELADO' },
  ])('cancelamento valida corpo %j', async (dados) => {
    await patch('cancelar').send(dados).expect(400);
    expect(banco.transaction).not.toHaveBeenCalled();
  });
  it('cancelamento propaga falha da auditoria para rollback transacional', async () => {
    Object.assign(linha, {
      status: 'EM_ANDAMENTO',
      entrada_em: null,
      saida_em: null,
    });
    const erro = new Error('Auditoria indisponível');
    historico.save.mockRejectedValueOnce(erro);
    await patch('cancelar').send({ justificativa: 'Motivo' }).expect(500);
    await expect(banco.transaction.mock.results[0].value).rejects.toBe(erro);
  });

  it('conclui conferência → autorização → pagamento, identificando cada responsável', async () => {
    await patch('conferir').expect(200);
    expect(linha).toMatchObject({
      status: 'AGUARDANDO_AUTORIZACAO',
      conferida_por: '7',
      conferida_em: agora,
    });
    perfil = 'ADMINISTRADOR';
    await patch('autorizar').expect(200);
    expect(linha).toMatchObject({
      status: 'AUTORIZADO',
      decidida_por: '8',
      decidida_em: agora,
    });
    perfil = 'RH';
    await patch('pagar').send(body('pagar')).expect(200);
    expect(linha).toMatchObject({
      status: 'PAGO',
      paga_por: '7',
      data_pagamento: '2026-09-29',
      valor_calculado: '204.00',
    });
    expect(historico.save.mock.calls.map((call) => call[0].acao)).toEqual([
      'CONFERENCIA',
      'AUTORIZACAO',
      'PAGAMENTO',
    ]);
    expect(historico.save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        usuario_id: '7',
        dados_anteriores: expect.objectContaining({
          status: 'AUTORIZADO',
          data_pagamento: null,
        }),
        dados_novos: expect.objectContaining({
          status: 'PAGO',
          data_pagamento: '2026-09-29',
        }),
      }),
    );
    expect(manager.findOne).toHaveBeenCalledWith(Jornada, {
      where: { id: '1' },
      lock: { mode: 'pessimistic_write' },
    });
    expect(manager.getRepository).toHaveBeenCalledWith(HistoricoJornada);
    expect(banco.getRepository).not.toHaveBeenCalled();
  });
  it('rejeita, corrige, recalcula e exige nova conferência e autorização', async () => {
    await patch('conferir').expect(200);
    perfil = 'ADMINISTRADOR';
    await patch('rejeitar')
      .send({ justificativa: '  Corrigir horário  ' })
      .expect(200);
    expect(linha.justificativa_rejeicao).toBe('Corrigir horário');
    perfil = 'RH';
    await patch('corrigir')
      .send({ saida_em: '2026-09-28T15:00:00Z', valor_hora: 30 })
      .expect(200);
    expect(linha).toMatchObject({
      status: 'AGUARDANDO_CONFERENCIA',
      minutos_trabalhados: 420,
      valor_calculado: '210.00',
      valor_hora: '30.00',
      conferida_por: null,
      decidida_por: null,
      justificativa_rejeicao: null,
    });
    expect(historico.save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        acao: 'CORRECAO',
        dados_anteriores: expect.objectContaining({
          justificativa_rejeicao: 'Corrigir horário',
          decidida_por: '8',
        }),
        dados_novos: expect.objectContaining({
          justificativa_rejeicao: null,
          valor_calculado: '210.00',
        }),
      }),
    );
    await patch('pagar').send(body('pagar')).expect(409);
    perfil = 'ADMINISTRADOR';
    await patch('autorizar').expect(409);
    perfil = 'RH';
    await patch('conferir').expect(200);
    perfil = 'ADMINISTRADOR';
    await patch('autorizar').expect(200);
    perfil = 'RH';
    await patch('pagar').send(body('pagar')).expect(200);
  });
  it('corrige intervalo e permite removê-lo explicitamente', async () => {
    await patch('corrigir')
      .send({
        inicio_intervalo_em: '2026-09-28T12:00:00Z',
        fim_intervalo_em: '2026-09-28T13:00:00Z',
      })
      .expect(200);
    expect(linha.valor_calculado).toBe('178.50');
    await patch('corrigir')
      .send({ inicio_intervalo_em: null, fim_intervalo_em: null })
      .expect(200);
    expect(linha.valor_calculado).toBe('204.00');
  });
  it('corrige totais divergentes sem alterar cadastros ou a função original', async () => {
    linha.valor_calculado = '999.00';
    await patch('conferir').expect(409);
    await patch('corrigir').send({ valor_hora: '25.50' }).expect(200);
    expect(linha.valor_calculado).toBe('204.00');
    expect(
      manager.findOne.mock.calls.every((call) =>
        [Usuario, Jornada].includes(call[0]),
      ),
    ).toBe(true);
  });
  it.each(rotas)('%s exige token e perfil próprio', async (rota) => {
    await http().patch(`/jornadas/1/${rota}`).send(body(rota)).expect(401);
    const permitido = ['autorizar', 'rejeitar'].includes(rota)
      ? 'ADMINISTRADOR'
      : 'RH';
    for (const outro of ['OPERACIONAL', 'RH', 'ADMINISTRADOR'].filter(
      (p) => p !== permitido,
    )) {
      perfil = outro;
      await patch(rota).send(body(rota)).expect(403);
    }
    expect(banco.transaction).not.toHaveBeenCalled();
  });
  for (const rota of rotas) {
    const validos =
      rota === 'corrigir'
        ? ['AGUARDANDO_CONFERENCIA', 'REJEITADO']
        : rota === 'conferir'
          ? ['AGUARDANDO_CONFERENCIA']
          : rota === 'pagar'
            ? ['AUTORIZADO']
            : ['AGUARDANDO_AUTORIZACAO'];
    it.each(STATUS_JORNADA.filter((status) => !validos.includes(status)))(
      `${rota} recusa status %s`,
      async (status) => {
        preparar(status);
        perfil = ['autorizar', 'rejeitar'].includes(rota)
          ? 'ADMINISTRADOR'
          : 'RH';
        await patch(rota).send(body(rota)).expect(409);
        expect(repo.update).not.toHaveBeenCalled();
        expect(historico.save).not.toHaveBeenCalled();
      },
    );
  }
  it.each(rotas)(
    'repetir %s não duplica histórico nem sobrescreve a primeira ação',
    async (rota) => {
      preparar(
        rota === 'pagar'
          ? 'AUTORIZADO'
          : ['autorizar', 'rejeitar'].includes(rota)
            ? 'AGUARDANDO_AUTORIZACAO'
            : 'AGUARDANDO_CONFERENCIA',
      );
      perfil = ['autorizar', 'rejeitar'].includes(rota)
        ? 'ADMINISTRADOR'
        : 'RH';
      await patch(rota).send(body(rota)).expect(200);
      await patch(rota).send(body(rota)).expect(409);
      expect(historico.save).toHaveBeenCalledOnce();
    },
  );
  it.each([
    {},
    { justificativa: '' },
    { justificativa: ' ' },
    { justificativa: null },
    { justificativa: 'x'.repeat(1001) },
    { justificativa: 'Motivo', status: 'PAGO' },
  ])('rejeita justificativa inválida %j', async (dados) => {
    perfil = 'ADMINISTRADOR';
    await patch('rejeitar').send(dados).expect(400);
    expect(banco.transaction).not.toHaveBeenCalled();
  });
  it.each([
    {},
    { data_pagamento: null },
    { data_pagamento: '2026-02-29' },
    { data_pagamento: '2026-09-29T00:00:00Z' },
    { data_pagamento: '2026-09-29', valor: '1.00' },
  ])('rejeita pagamento inválido %j', async (dados) => {
    await patch('pagar').send(dados).expect(400);
    expect(banco.transaction).not.toHaveBeenCalled();
  });
  it.each([
    {},
    { entrada_em: null },
    { saida_em: '2026-09-28T15:00:00' },
    { saida_em: '2026-02-30T15:00:00Z' },
    { saida_em: '2026-09-28T24:00:00Z' },
    { saida_em: '2026-09-28T15:00:00.123Z' },
    { valor_hora: 0 },
    { valor_hora: '1.234' },
    { status: 'PAGO' },
    { minutos_trabalhados: 1 },
    { prestador_id: '5' },
    { data_jornada: '2026-02-30' },
  ])('rejeita correção inválida %j', async (dados) => {
    await patch('corrigir').send(dados).expect(400);
    expect(banco.transaction).not.toHaveBeenCalled();
  });
  it('rejeita correção com intervalo incompleto ou saída anterior à entrada', async () => {
    await patch('corrigir')
      .send({ inicio_intervalo_em: '2026-09-28T12:00:00Z' })
      .expect(409);
    await patch('corrigir')
      .send({ saida_em: '2026-09-28T07:00:00Z' })
      .expect(409);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('exige jornada encerrada e totais coerentes na conferência', async () => {
    linha.saida_em = null;
    await patch('conferir').expect(409);
    linha.saida_em = new Date('2026-09-28T16:00:00Z');
    linha.minutos_trabalhados = 1;
    await patch('conferir').expect(409);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('exige metadados de conferência e autorização', async () => {
    linha.status = 'AGUARDANDO_AUTORIZACAO';
    perfil = 'ADMINISTRADOR';
    await patch('autorizar').expect(409);
    preparar('AUTORIZADO');
    linha.decidida_em = null;
    perfil = 'RH';
    await patch('pagar').send(body('pagar')).expect(409);
  });
  it('revalida situação e perfil do autor na transação', async () => {
    manager.findOne.mockResolvedValueOnce({ perfil: 'RH', ativo: false });
    await patch('conferir').expect(403);
    manager.findOne.mockResolvedValueOnce({
      perfil: 'OPERACIONAL',
      ativo: true,
    });
    await patch('conferir').expect(403);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('rejeita ID inválido, jornada ausente e corpo em operações sem parâmetros', async () => {
    await http()
      .patch('/jornadas/0/conferir')
      .auth(token, { type: 'bearer' })
      .expect(400);
    await patch('conferir').send({ conferida_por: '1' }).expect(400);
    manager.findOne
      .mockResolvedValueOnce({ ativo: true, perfil: 'RH' })
      .mockResolvedValueOnce(null);
    await patch('conferir').expect(404);
  });
  it('propaga falha de histórico para rejeitar a transação', async () => {
    const erro = new Error('Falha no histórico');
    historico.save.mockRejectedValueOnce(erro);
    await patch('conferir').expect(500);
    await expect(banco.transaction.mock.results[0].value).rejects.toBe(erro);
    expect(banco.getRepository).not.toHaveBeenCalled();
  });
});
