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
import { HistoricoJornada } from './historico-jornada.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';

// HTTP/guard/service reais; banco e relógio SQL simulados. Não comprova locks do MySQL.
describe('Jornadas: eventos HTTP', () => {
  let app: INestApplication;
  let linha: Jornada;
  let agora: Date;
  const data = (hora: string) => new Date(`2026-09-28T${hora}:00Z`);
  const autor = { id: '7', ativo: true, perfil: 'OPERACIONAL' };
  const auth = { autenticar: vi.fn() };
  const repo = { update: vi.fn(), findOneByOrFail: vi.fn() };
  const historico = { create: vi.fn(), save: vi.fn() };
  const manager = {
    find: vi.fn().mockResolvedValue([]),
    findOne: vi.fn(),
    getRepository: vi.fn(),
    query: vi.fn(),
  };
  const banco = { transaction: vi.fn(), getRepository: vi.fn() };
  const rotas = ['entrada', 'inicio-intervalo', 'fim-intervalo', 'saida'];
  const token = 't'.repeat(43);
  const http = () => request(app.getHttpServer());
  const evento = (rota: string) =>
    http().patch(`/jornadas/1/${rota}`).auth(token, { type: 'bearer' });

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
    linha = Object.assign(new Jornada(), {
      id: '1',
      prestador_id: '2',
      funcao_id: '3',
      setor_id: '4',
      data_jornada: '2026-09-28',
      valor_hora: '25.50',
      status: 'AUTORIZADA_PARA_REALIZACAO',
      realizacao_decidida_por: '9',
      realizacao_decidida_em: data('07:00'),
      justificativa_rejeicao_realizacao: null,
      legado_sem_aprovacao_previa: false,
      criada_por: '8',
      entrada_em: null,
      inicio_intervalo_em: null,
      fim_intervalo_em: null,
      saida_em: null,
      minutos_trabalhados: null,
      valor_calculado: null,
    });
    agora = data('08:00');
    auth.autenticar.mockResolvedValue(autor);
    manager.findOne.mockImplementation((entity: unknown) =>
      Promise.resolve(entity === Usuario ? autor : linha),
    );
    manager.getRepository.mockImplementation((entity: unknown) =>
      entity === Jornada ? repo : historico,
    );
    manager.query.mockImplementation(() => Promise.resolve([{ agora }]));
    banco.transaction.mockImplementation(
      (callback: (m: typeof manager) => Promise<unknown>) => callback(manager),
    );
    repo.update.mockImplementation((_id: string, campos: Partial<Jornada>) => {
      linha = Object.assign(new Jornada(), linha, campos);
      return Promise.resolve({ affected: 1 });
    });
    repo.findOneByOrFail.mockImplementation(() => Promise.resolve(linha));
    historico.create.mockImplementation((value: unknown) => value);
    historico.save.mockResolvedValue({ id: '1' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('registra fluxo completo, calcula e audita antes/depois com o autor do token', async () => {
    await evento('entrada').expect(200);
    agora = data('12:00');
    await evento('inicio-intervalo').send({}).expect(200);
    agora = data('13:00');
    await evento('fim-intervalo').expect(200);
    agora = data('16:00');
    const res = await evento('saida').expect(200);
    expect(res.body).toMatchObject({
      status: 'AGUARDANDO_CONFERENCIA',
      minutos_trabalhados: 420,
      valor_calculado: '178.50',
      valor_hora: '25.50',
      saida_em: agora.toISOString(),
      criada_por: '8',
    });
    expect(historico.save).toHaveBeenCalledTimes(4);
    expect(historico.save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        jornada_id: '1',
        usuario_id: '7',
        acao: 'SAIDA',
        dados_anteriores: expect.objectContaining({
          status: 'EM_ANDAMENTO',
          saida_em: null,
          valor_calculado: null,
        }),
        dados_novos: expect.objectContaining({
          status: 'AGUARDANDO_CONFERENCIA',
          minutos_trabalhados: 420,
          valor_calculado: '178.50',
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
  it('permite saída sem intervalo e usa só o valor histórico da jornada', async () => {
    linha.status = 'EM_ANDAMENTO';
    linha.entrada_em = data('08:00');
    agora = data('09:00');
    await evento('saida').expect(200);
    expect(linha.valor_calculado).toBe('25.50');
    expect(linha.minutos_trabalhados).toBe(60);
    expect(manager.findOne.mock.calls.map((call) => call[0])).toEqual([
      Usuario,
      Jornada,
    ]);
  });
  it('permite cruzar meia-noite sem vincular os eventos à data de referência', async () => {
    linha.status = 'EM_ANDAMENTO';
    linha.entrada_em = data('22:00');
    agora = new Date('2026-09-29T06:00:00Z');
    await evento('saida').expect(200);
    expect(linha.minutos_trabalhados).toBe(480);
    expect(linha.data_jornada).toBe('2026-09-28');
  });
  it('captura o relógio depois de adquirir o lock', async () => {
    await evento('entrada').expect(200);
    expect(manager.query).toHaveBeenCalledWith(
      'SELECT CURRENT_TIMESTAMP AS agora',
    );
    expect(manager.query.mock.invocationCallOrder[0]).toBeGreaterThan(
      manager.findOne.mock.invocationCallOrder[1],
    );
  });
  it.each(rotas)(
    'nega evento %s sem token ou com perfil indevido',
    async (rota) => {
      await http().patch(`/jornadas/1/${rota}`).expect(401);
      for (const perfil of ['RH', 'ADMINISTRADOR']) {
        auth.autenticar.mockResolvedValue({ ...autor, perfil });
        await evento(rota).expect(403);
      }
      expect(banco.transaction).not.toHaveBeenCalled();
    },
  );
  it('revalida autor ativo e perfil dentro da transação', async () => {
    for (const usuario of [
      { ...autor, ativo: false },
      { ...autor, perfil: 'RH' },
      null,
    ]) {
      manager.findOne.mockResolvedValueOnce(usuario);
      await evento('entrada').expect(403);
    }
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('retorna 400 para ID inválido e 404 para jornada inexistente', async () => {
    await http()
      .patch('/jornadas/0/entrada')
      .auth(token, { type: 'bearer' })
      .expect(400);
    manager.findOne.mockResolvedValueOnce(autor).mockResolvedValueOnce(null);
    await evento('entrada').expect(404);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it.each(rotas)('rejeita campos manuais no evento %s', async (rota) => {
    await evento(rota).send({ entrada_em: '2026-09-28T08:00:00Z' }).expect(400);
    await evento(rota).send({ usuario_id: '1', status: 'PAGO' }).expect(400);
    await evento(rota).send([]).expect(400);
    expect(banco.transaction).not.toHaveBeenCalled();
  });
  it.each(['inicio-intervalo', 'fim-intervalo', 'saida'])(
    'exige entrada antes de %s',
    async (rota) => {
      await evento(rota).expect(409);
      expect(repo.update).not.toHaveBeenCalled();
    },
  );
  it('exige início antes do fim de intervalo e intervalo fechado antes da saída', async () => {
    linha.status = 'EM_ANDAMENTO';
    linha.entrada_em = data('08:00');
    agora = data('12:00');
    await evento('fim-intervalo').expect(409);
    linha.inicio_intervalo_em = data('11:00');
    await evento('saida').expect(409);
    expect(repo.update).not.toHaveBeenCalled();
    expect(historico.save).not.toHaveBeenCalled();
  });
  it('recusa repetição dos quatro eventos sem duplicar histórico', async () => {
    for (const [index, rota] of rotas.entries()) {
      agora = data(['08:00', '12:00', '13:00', '16:00'][index]);
      await evento(rota).expect(200);
      await evento(rota).expect(409);
    }
    expect(repo.update).toHaveBeenCalledTimes(4);
    expect(historico.save).toHaveBeenCalledTimes(4);
  });
  it('não admite um segundo intervalo após o primeiro concluído', async () => {
    linha.status = 'EM_ANDAMENTO';
    linha.entrada_em = data('08:00');
    linha.inicio_intervalo_em = data('12:00');
    linha.fim_intervalo_em = data('13:00');
    agora = data('14:00');
    await evento('inicio-intervalo').expect(409);
  });
  it.each([
    'AGUARDANDO_CONFERENCIA',
    'AGUARDANDO_AUTORIZACAO',
    'AUTORIZADO',
    'REJEITADO',
    'PAGO',
  ] as const)('recusa eventos no status %s', async (status) => {
    linha.status = status;
    for (const rota of rotas) await evento(rota).expect(409);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('exige horários posteriores na precisão de segundos do banco', async () => {
    linha.status = 'EM_ANDAMENTO';
    linha.entrada_em = data('08:00');
    await evento('inicio-intervalo').expect(409);
    await evento('saida').expect(409);
    linha.inicio_intervalo_em = data('12:00');
    agora = data('12:00');
    await evento('fim-intervalo').expect(409);
    linha.fim_intervalo_em = data('13:00');
    agora = data('13:00');
    await evento('saida').expect(409);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('recusa relógio anterior à entrada ou inválido', async () => {
    linha.status = 'EM_ANDAMENTO';
    linha.entrada_em = data('09:00');
    await evento('saida').expect(409);
    agora = new Date('invalida');
    await evento('saida').expect(409);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('falha na atualização não grava histórico', async () => {
    const erro = new Error('Falha de escrita');
    repo.update.mockRejectedValueOnce(erro);
    await evento('entrada').expect(500);
    await expect(banco.transaction.mock.results[0].value).rejects.toBe(erro);
    expect(historico.save).not.toHaveBeenCalled();
  });
  it('propaga falha de histórico para a transação desfazer a operação', async () => {
    const erro = new Error('Falha de histórico');
    historico.save.mockRejectedValueOnce(erro);
    await evento('entrada').expect(500);
    await expect(banco.transaction.mock.results[0].value).rejects.toBe(erro);
    expect(banco.getRepository).not.toHaveBeenCalled();
  });
});
