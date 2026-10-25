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
import { Jornada } from './jornada.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { aplicarFluxo } from './jornadas.fluxo.js';
import { aplicarEvento } from './jornadas.eventos.js';
import { ESTADOS_ANTES_ENTRADA } from './jornadas.aprovacao.js';

describe('Duas aprovações: rotas, decisões independentes e bloqueios', () => {
  let app: INestApplication;
  let jornada: Jornada;
  let perfil: string;
  const agora = new Date('2026-10-24T08:00:00Z');
  const auth = { autenticar: vi.fn() };
  const repo = { update: vi.fn(), findOneByOrFail: vi.fn() };
  const historico = { create: vi.fn((v) => v), save: vi.fn() };
  const manager = {
    findOne: vi.fn(),
    find: vi.fn(),
    getRepository: vi.fn(),
    query: vi.fn(),
  };
  const banco = { transaction: vi.fn() };
  const patch = (rota: string) =>
    request(app.getHttpServer())
      .patch(`/jornadas/1/${rota}`)
      .auth('t'.repeat(43), { type: 'bearer' });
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
    app = module.createNestApplication({ logger: false });
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    vi.clearAllMocks();
    perfil = 'ADMINISTRADOR';
    jornada = Object.assign(new Jornada(), {
      id: '1',
      criada_por: '7',
      status: 'AGUARDANDO_AUTORIZACAO_REALIZACAO',
      entrada_em: null,
      inicio_intervalo_em: null,
      fim_intervalo_em: null,
      saida_em: null,
      realizacao_decidida_por: null,
      realizacao_decidida_em: null,
      justificativa_rejeicao_realizacao: null,
      legado_sem_aprovacao_previa: false,
      decidida_por: null,
      decidida_em: null,
      justificativa_rejeicao: null,
      valor_hora: '20.00',
    });
    auth.autenticar.mockImplementation(async () => ({
      id: '7',
      perfil,
      ativo: true,
    }));
    manager.findOne.mockImplementation(async (entity) =>
      entity === Usuario ? { id: '7', perfil, ativo: true } : jornada,
    );
    manager.find.mockResolvedValue([]);
    manager.query.mockResolvedValue([{ agora }]);
    manager.getRepository.mockImplementation((entity) =>
      entity === Jornada ? repo : historico,
    );
    banco.transaction.mockImplementation(async (fn) => fn(manager));
    repo.update.mockImplementation(async (_id, campos) =>
      Object.assign(jornada, campos),
    );
    repo.findOneByOrFail.mockImplementation(async () => jornada);
    historico.save.mockResolvedValue({});
  });
  it('autoriza realização sem autorizar pagamento e registra histórico separado', async () => {
    await patch('autorizar-realizacao').expect(200);
    expect(jornada).toMatchObject({
      status: 'AUTORIZADA_PARA_REALIZACAO',
      realizacao_decidida_por: '7',
      realizacao_decidida_em: agora,
      decidida_por: null,
      decidida_em: null,
    });
    expect(historico.save).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: 'AUTORIZACAO_REALIZACAO',
        dados_novos: expect.objectContaining({ realizacao_decidida_por: '7' }),
      }),
    );
    await patch('autorizar').expect(409);
    perfil = 'RH';
    await patch('pagar').send({ data_pagamento: '2026-10-24' }).expect(409);
  });
  it('entrada aguarda ADM e depois inicia execução', async () => {
    perfil = 'OPERACIONAL';
    await patch('entrada').expect(409);
    perfil = 'ADMINISTRADOR';
    await patch('autorizar-realizacao').expect(200);
    perfil = 'OPERACIONAL';
    await patch('entrada').expect(200);
    expect(jornada.status).toBe('EM_ANDAMENTO');
    await patch('entrada').expect(409);
  });
  it('rejeita realização com motivo sem preencher decisão de pagamento', async () => {
    await patch('rejeitar-realizacao')
      .send({ justificativa: '  Ajustar escala  ' })
      .expect(200);
    expect(jornada).toMatchObject({
      status: 'REALIZACAO_REJEITADA',
      justificativa_rejeicao_realizacao: 'Ajustar escala',
      decidida_em: null,
    });
    perfil = 'OPERACIONAL';
    await patch('entrada').expect(409);
  });
  it.each(['autorizar-realizacao', 'rejeitar-realizacao'])(
    'recusa repetição de %s',
    async (rota) => {
      await patch(rota)
        .send(rota.startsWith('rejeitar') ? { justificativa: 'Motivo' } : {})
        .expect(200);
      await patch(rota)
        .send(
          rota.startsWith('rejeitar') ? { justificativa: 'Outro motivo' } : {},
        )
        .expect(409);
      expect(historico.save).toHaveBeenCalledTimes(1);
    },
  );
  it.each(['OPERACIONAL', 'RH'])(
    'não concede decisões iniciais a %s',
    async (p) => {
      perfil = p;
      await patch('autorizar-realizacao').expect(403);
      await patch('rejeitar-realizacao')
        .send({ justificativa: 'Motivo' })
        .expect(403);
      expect(repo.update).not.toHaveBeenCalled();
    },
  );
  it.each([
    {},
    { justificativa: '' },
    { justificativa: 'a'.repeat(1001) },
    { justificativa: 'Motivo', usuario_id: '9' },
  ])('valida motivo da rejeição %j', async (body) => {
    await patch('rejeitar-realizacao').send(body).expect(400);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('recusa corpo que forja autorização e entrada anteriores', async () => {
    await patch('autorizar-realizacao')
      .send({ entrada_em: agora.toISOString() })
      .expect(400);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it.each(ESTADOS_ANTES_ENTRADA)(
    'criador cancela em %s antes de marcações',
    async (status) => {
      jornada.status = status as Jornada['status'];
      perfil = 'OPERACIONAL';
      await patch('cancelar')
        .send({ justificativa: 'Escala corrigida' })
        .expect(200);
    },
  );
  it('não aprova jornada que contém marcação inconsistente', async () => {
    jornada.fim_intervalo_em = agora;
    await patch('autorizar-realizacao').expect(409);
  });
  it('não aceita somente o status autorizado sem metadados', async () => {
    jornada.status = 'AUTORIZADA_PARA_REALIZACAO';
    perfil = 'OPERACIONAL';
    await patch('entrada').expect(409);
  });
  it('não permite entrada anterior à decisão', () => {
    Object.assign(jornada, {
      status: 'AUTORIZADA_PARA_REALIZACAO',
      realizacao_decidida_por: '7',
      realizacao_decidida_em: agora,
    });
    expect(() =>
      aplicarEvento(jornada, 'ENTRADA', new Date(agora.getTime() - 1000)),
    ).toThrow();
  });
  it('legado iniciado pode continuar; legado sem entrada não pode iniciar', () => {
    Object.assign(jornada, {
      status: 'EM_ANDAMENTO',
      legado_sem_aprovacao_previa: true,
      entrada_em: new Date('2026-10-24T07:00:00Z'),
    });
    expect(aplicarEvento(jornada, 'SAIDA', agora).status).toBe(
      'AGUARDANDO_CONFERENCIA',
    );
    jornada.entrada_em = null;
    expect(() => aplicarEvento(jornada, 'ENTRADA', agora)).toThrow();
  });
  it('sem aprovação nem flag legada, execução antiga é bloqueada', () => {
    Object.assign(jornada, {
      status: 'EM_ANDAMENTO',
      entrada_em: new Date('2026-10-24T07:00:00Z'),
    });
    expect(() => aplicarEvento(jornada, 'SAIDA', agora)).toThrow();
  });
  it('correção e decisão de pagamento preservam aprovação de realização', () => {
    Object.assign(jornada, {
      status: 'REJEITADO',
      realizacao_decidida_por: '9',
      realizacao_decidida_em: new Date('2026-10-24T06:00:00Z'),
      entrada_em: new Date('2026-10-24T07:00:00Z'),
      saida_em: agora,
      minutos_trabalhados: 60,
      valor_calculado: '20.00',
    });
    Object.assign(
      jornada,
      aplicarFluxo(
        jornada,
        { acao: 'CORRECAO', dados: { valor_hora: '30.00' } },
        '7',
        agora,
      ),
    );
    Object.assign(
      jornada,
      aplicarFluxo(jornada, { acao: 'CONFERENCIA' }, '7', agora),
    );
    Object.assign(
      jornada,
      aplicarFluxo(jornada, { acao: 'AUTORIZACAO' }, '8', agora),
    );
    expect(jornada.realizacao_decidida_por).toBe('9');
    expect(jornada.decidida_por).toBe('8');
    expect(() =>
      aplicarFluxo(
        Object.assign(new Jornada(), jornada, {
          status: 'AGUARDANDO_CONFERENCIA' as const,
        }),
        {
          acao: 'CORRECAO',
          dados: { entrada_em: new Date('2026-10-24T05:00:00Z') },
        },
        '7',
        agora,
      ),
    ).toThrow();
  });
});
