import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import {
  Between,
  DataSource,
  In,
  IsNull,
  LessThanOrEqual,
  MoreThanOrEqual,
} from 'typeorm';
import request from 'supertest';
import { AcessoGuard } from '../auth/acesso.guard.js';
import { AuthService } from '../auth/auth.service.js';
import { JornadasController } from './jornadas.controller.js';
import { JornadasService } from './jornadas.service.js';
import { Jornada } from './jornada.entity.js';
import { HistoricoJornada } from './historico-jornada.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { Prestador } from '../prestadores/prestador.entity.js';
import { Funcao } from '../funcoes/funcao.entity.js';
import { Setor } from '../setores/setor.entity.js';

// HTTP, pipes, service e guard reais; sessão e banco simulados. A concorrência e
// o rollback do MySQL exigem teste de integração, não são provados por este mock.
describe('Jornadas: criação e consulta', () => {
  let app: INestApplication;
  const dto = {
    prestador_id: '1',
    funcao_id: '2',
    setor_id: '3',
    data_jornada: '2026-09-28',
  };
  const registro = {
    id: '9007199254740993',
    ...dto,
    valor_hora: '25.50',
    status: 'AGUARDANDO_AUTORIZACAO_REALIZACAO',
    criada_por: '7',
    entrada_em: null,
    saida_em: null,
    valor_calculado: null,
  };
  const autor = { id: '7', ativo: true, perfil: 'RH' };
  const auth = { autenticar: vi.fn() };
  const jornadaRepo = {
    create: vi.fn(),
    save: vi.fn(),
    findOneByOrFail: vi.fn(),
    findOneBy: vi.fn(),
    find: vi.fn(),
  };
  const historicoRepo = { create: vi.fn(), save: vi.fn(), find: vi.fn() };
  const usuariosRepo = { find: vi.fn() };
  const manager = { find: vi.fn(), findOne: vi.fn(), getRepository: vi.fn() };
  const banco = { transaction: vi.fn(), getRepository: vi.fn() };
  const cadastros = new Map<unknown, unknown>();
  const token = 't'.repeat(43);
  const http = () => request(app.getHttpServer());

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
    auth.autenticar.mockResolvedValue(autor);
    cadastros.clear();
    cadastros.set(Usuario, autor);
    cadastros.set(Prestador, { id: '1', ativo: true });
    cadastros.set(Funcao, { id: '2', ativo: true, valor_hora: '25.50' });
    cadastros.set(Setor, { id: '3', ativo: true });
    cadastros.set(Jornada, null);
    manager.findOne.mockImplementation((entity: unknown) =>
      Promise.resolve(cadastros.get(entity)),
    );
    manager.getRepository.mockImplementation((entity: unknown) =>
      entity === Jornada ? jornadaRepo : historicoRepo,
    );
    banco.getRepository.mockImplementation((entity: unknown) => {
      if (entity === Usuario) return usuariosRepo;
      return entity === Jornada ? jornadaRepo : historicoRepo;
    });
    usuariosRepo.find.mockResolvedValue([
      { id: '7', nome: 'Marina Costa', perfil: 'RH' },
    ]);
    banco.transaction.mockImplementation(
      (callback: (m: typeof manager) => Promise<unknown>) => callback(manager),
    );
    jornadaRepo.create.mockImplementation((value: unknown) => value);
    jornadaRepo.save.mockResolvedValue({ id: registro.id });
    jornadaRepo.findOneByOrFail.mockResolvedValue(registro);
    jornadaRepo.findOneBy.mockResolvedValue(registro);
    jornadaRepo.find.mockResolvedValue([registro]);
    historicoRepo.create.mockImplementation((value: unknown) => value);
    historicoRepo.save.mockResolvedValue({ id: '1' });
    historicoRepo.find.mockResolvedValue([
      { id: '1', jornada_id: registro.id, usuario_id: '7', acao: 'CRIACAO' },
    ]);
  });
  afterAll(async () => {
    await app.close();
  });

  it.each(['RH', 'OPERACIONAL'])(
    'permite criar como %s com autor do token e valor histórico',
    async (perfil) => {
      auth.autenticar.mockResolvedValue({ ...autor, perfil });
      cadastros.set(Usuario, { ...autor, perfil });
      await http()
        .post('/jornadas')
        .auth(token, { type: 'bearer' })
        .send(dto)
        .expect(201, registro);
      expect(jornadaRepo.save).toHaveBeenCalledWith({
        ...dto,
        legado_sem_aprovacao_previa: false,
        valor_hora: '25.50',
        status: 'AGUARDANDO_AUTORIZACAO_REALIZACAO',
        criada_por: '7',
      });
      expect(historicoRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          jornada_id: registro.id,
          usuario_id: '7',
          acao: 'CRIACAO',
          dados_anteriores: null,
          dados_novos: expect.objectContaining({
            ...dto,
            valor_hora: '25.50',
            status: 'AGUARDANDO_AUTORIZACAO_REALIZACAO',
            criada_por: '7',
          }),
        }),
      );
      expect(banco.transaction).toHaveBeenCalledOnce();
      expect(manager.getRepository).toHaveBeenCalledWith(Jornada);
      expect(manager.getRepository).toHaveBeenCalledWith(HistoricoJornada);
      expect(banco.getRepository).not.toHaveBeenCalled();
    },
  );
  it('bloqueia o prestador antes de verificar jornada aberta e usa leitura atual com lock', async () => {
    await http()
      .post('/jornadas')
      .auth(token, { type: 'bearer' })
      .send(dto)
      .expect(201);
    expect(manager.findOne).toHaveBeenNthCalledWith(2, Prestador, {
      where: { id: '1' },
      lock: { mode: 'pessimistic_write' },
    });
    expect(manager.findOne).toHaveBeenNthCalledWith(3, Jornada, {
      where: {
        prestador_id: '1',
        status: In([
          'AGUARDANDO_AUTORIZACAO_REALIZACAO',
          'AUTORIZADA_PARA_REALIZACAO',
          'EM_ANDAMENTO',
        ]),
      },
      lock: { mode: 'pessimistic_write' },
    });
    expect(manager.findOne).toHaveBeenCalledWith(Funcao, {
      where: { id: '2' },
      lock: { mode: 'pessimistic_read' },
    });
    expect(manager.findOne).toHaveBeenCalledWith(Setor, {
      where: { id: '3' },
      lock: { mode: 'pessimistic_read' },
    });
  });
  it('nega criação ao Administrador antes de iniciar transação', async () => {
    auth.autenticar.mockResolvedValue({ ...autor, perfil: 'ADMINISTRADOR' });
    await http()
      .post('/jornadas')
      .auth(token, { type: 'bearer' })
      .send(dto)
      .expect(403);
    expect(banco.transaction).not.toHaveBeenCalled();
  });
  it('exige token em todas as rotas', async () => {
    await http().post('/jornadas').send(dto).expect(401);
    await http().get('/jornadas').expect(401);
    await http().get('/jornadas/1').expect(401);
    await http().get('/jornadas/1/historico').expect(401);
  });
  it.each(['RH', 'OPERACIONAL', 'ADMINISTRADOR'])(
    'permite consultas ao perfil %s',
    async (perfil) => {
      auth.autenticar.mockResolvedValue({ ...autor, perfil });
      await http()
        .get('/jornadas')
        .auth(token, { type: 'bearer' })
        .expect(200, [registro]);
      await http()
        .get(`/jornadas/${registro.id}`)
        .auth(token, { type: 'bearer' })
        .expect(200, {
          ...registro,
          realizacao_decidida_por_usuario: null,
          decidida_por_usuario: null,
        });
      await http()
        .get(`/jornadas/${registro.id}/historico`)
        .auth(token, { type: 'bearer' })
        .expect(200);
      expect(jornadaRepo.findOneBy).toHaveBeenCalledWith({
        id: registro.id,
        excluida_em: IsNull(),
      });
      expect(historicoRepo.find).toHaveBeenCalledWith({
        where: { jornada_id: registro.id },
        order: { criado_em: 'ASC', id: 'ASC' },
      });
    },
  );
  it('identifica os dois responsáveis na jornada e associa o autor do histórico', async () => {
    jornadaRepo.findOneBy.mockResolvedValue({
      ...registro,
      realizacao_decidida_por: '8',
      decidida_por: '9',
    });
    usuariosRepo.find.mockResolvedValue([
      {
        id: '8',
        nome: 'Ana Lima',
        perfil: 'ADMINISTRADOR',
        email: 'ana@example.com',
      },
      { id: '9', nome: 'João Reis', perfil: 'ADMINISTRADOR' },
    ]);
    historicoRepo.find.mockResolvedValue([
      {
        id: '2',
        usuario_id: '8',
        acao: 'AUTORIZACAO_REALIZACAO',
        dados_anteriores: { decidida_por: '9' },
        dados_novos: {
          realizacao_decidida_por: '8',
          conferida_por: '91',
          prestador_id: '5',
        },
      },
    ]);

    const detalhe = await http()
      .get(`/jornadas/${registro.id}`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(detalhe.body.realizacao_decidida_por_usuario).toEqual({
      nome: 'Ana Lima',
      perfil: 'ADMINISTRADOR',
    });
    expect(detalhe.body.decidida_por_usuario).toEqual({
      nome: 'João Reis',
      perfil: 'ADMINISTRADOR',
    });
    expect(usuariosRepo.find).toHaveBeenCalledWith({
      where: { id: In(['8', '9']) },
      select: { id: true, nome: true, perfil: true },
    });
    await http()
      .get(`/jornadas/${registro.id}/historico`)
      .auth(token, { type: 'bearer' })
      .expect(200, [
        {
          id: '2',
          usuario_id: '8',
          acao: 'AUTORIZACAO_REALIZACAO',
          dados_anteriores: { decidida_por: '9' },
          dados_novos: {
            realizacao_decidida_por: '8',
            conferida_por: '91',
            prestador_id: '5',
          },
          autor: { nome: 'Ana Lima', perfil: 'ADMINISTRADOR' },
          usuarios_referenciados: {
            '8': { nome: 'Ana Lima', perfil: 'ADMINISTRADOR' },
            '9': { nome: 'João Reis', perfil: 'ADMINISTRADOR' },
            '91': null,
          },
        },
      ]);
  });
  it.each([Prestador, Funcao, Setor])(
    'rejeita referência inexistente %s',
    async (entity) => {
      cadastros.set(entity, null);
      await http()
        .post('/jornadas')
        .auth(token, { type: 'bearer' })
        .send(dto)
        .expect(404);
      expect(jornadaRepo.save).not.toHaveBeenCalled();
      expect(historicoRepo.save).not.toHaveBeenCalled();
    },
  );
  it.each([Prestador, Funcao, Setor])(
    'rejeita cadastro inativo %s',
    async (entity) => {
      cadastros.set(entity, { ativo: false });
      await http()
        .post('/jornadas')
        .auth(token, { type: 'bearer' })
        .send(dto)
        .expect(409);
      expect(jornadaRepo.save).not.toHaveBeenCalled();
    },
  );
  it('revalida autor dentro da transação', async () => {
    cadastros.set(Usuario, { ...autor, ativo: false });
    await http()
      .post('/jornadas')
      .auth(token, { type: 'bearer' })
      .send(dto)
      .expect(403);
    expect(jornadaRepo.save).not.toHaveBeenCalled();
  });
  it('rejeita outra jornada em andamento mesmo em data diferente', async () => {
    cadastros.set(Jornada, { ...registro, data_jornada: '2026-09-27' });
    await http()
      .post('/jornadas')
      .auth(token, { type: 'bearer' })
      .send(dto)
      .expect(409);
    expect(jornadaRepo.save).not.toHaveBeenCalled();
  });
  it.each(['0.00', '-1.00', '100000000.00'])(
    'rejeita valor inválido da função: %s',
    async (valor_hora) => {
      cadastros.set(Funcao, { ativo: true, valor_hora });
      await http()
        .post('/jornadas')
        .auth(token, { type: 'bearer' })
        .send(dto)
        .expect(409);
    },
  );
  it('mantém o valor histórico ao consultar depois da alteração da função', async () => {
    await http()
      .post('/jornadas')
      .auth(token, { type: 'bearer' })
      .send(dto)
      .expect(201);
    cadastros.set(Funcao, { ativo: true, valor_hora: '99.00' });
    await http()
      .get(`/jornadas/${registro.id}`)
      .auth(token, { type: 'bearer' })
      .expect(200, {
        ...registro,
        realizacao_decidida_por_usuario: null,
        decidida_por_usuario: null,
      });
  });
  it('propaga falha no histórico para a transação, permitindo rollback', async () => {
    const erro = new Error('Falha ao persistir histórico');
    historicoRepo.save.mockRejectedValueOnce(erro);
    await http()
      .post('/jornadas')
      .auth(token, { type: 'bearer' })
      .send(dto)
      .expect(500);
    await expect(banco.transaction.mock.results[0].value).rejects.toBe(erro);
    expect(banco.getRepository).not.toHaveBeenCalled();
  });

  it.each([
    { prestador_id: 1 },
    { prestador_id: null },
    { prestador_id: '0' },
    { funcao_id: '-1' },
    { setor_id: '18446744073709551616' },
    { data_jornada: '2026-02-29' },
    { data_jornada: '2026-04-31' },
    { data_jornada: '2026-13-01' },
    { data_jornada: '2026-00-01' },
    { data_jornada: '2026-01-00' },
    { data_jornada: '0999-01-01' },
    { data_jornada: '2026-9-28' },
    { data_jornada: '2026-09-28T12:00:00Z' },
    { data_jornada: null },
    { valor_hora: '10.00' },
    { criada_por: '1' },
    { status: 'PAGO' },
    { entrada_em: '2026-09-28' },
  ])(
    'rejeita corpo inválido ou campos controlados pelo servidor %j',
    async (campos) => {
      await http()
        .post('/jornadas')
        .auth(token, { type: 'bearer' })
        .send({ ...dto, ...campos })
        .expect(400);
      expect(banco.transaction).not.toHaveBeenCalled();
    },
  );
  it('rejeita cadastro incompleto e aceita dia bissexto válido', async () => {
    await http()
      .post('/jornadas')
      .auth(token, { type: 'bearer' })
      .send({})
      .expect(400);
    await http()
      .post('/jornadas')
      .auth(token, { type: 'bearer' })
      .send({ ...dto, data_jornada: '2028-02-29' })
      .expect(201);
    expect(jornadaRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ data_jornada: '2028-02-29' }),
    );
  });
  it('combina filtros e ordena por data e ID decrescentes', async () => {
    await http()
      .get(
        '/jornadas?prestador_id=1&status=PAGO&data_inicio=2026-09-01&data_fim=2026-09-30',
      )
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(jornadaRepo.find).toHaveBeenCalledWith({
      where: {
        prestador_id: '1',
        excluida_em: IsNull(),
        status: 'PAGO',
        data_jornada: Between('2026-09-01', '2026-09-30'),
      },
      order: { data_jornada: 'DESC', id: 'DESC' },
    });
  });
  it('aceita período aberto e retorna lista vazia', async () => {
    jornadaRepo.find.mockResolvedValue([]);
    await http()
      .get('/jornadas?data_inicio=2026-09-01')
      .auth(token, { type: 'bearer' })
      .expect(200, []);
    expect(jornadaRepo.find).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          data_jornada: MoreThanOrEqual('2026-09-01'),
          excluida_em: IsNull(),
        },
      }),
    );
    await http()
      .get('/jornadas?data_fim=2026-09-30')
      .auth(token, { type: 'bearer' })
      .expect(200, []);
    expect(jornadaRepo.find).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          data_jornada: LessThanOrEqual('2026-09-30'),
          excluida_em: IsNull(),
        },
      }),
    );
  });
  it.each([
    'status=OUTRO',
    'prestador_id=0',
    'status=PAGO&status=REJEITADO',
    'data_inicio=2026-02-30',
    'data_inicio=2026-09-30&data_fim=2026-09-01',
    'desconhecido=1',
  ])('rejeita filtro inválido %s', async (query) => {
    await http()
      .get(`/jornadas?${query}`)
      .auth(token, { type: 'bearer' })
      .expect(400);
    expect(jornadaRepo.find).not.toHaveBeenCalled();
  });
  it('distingue ID inválido, inexistente e histórico vazio', async () => {
    await http()
      .get('/jornadas/abc')
      .auth(token, { type: 'bearer' })
      .expect(400);
    await http()
      .get('/jornadas/0/historico')
      .auth(token, { type: 'bearer' })
      .expect(400);
    jornadaRepo.findOneBy.mockResolvedValue(null);
    await http().get('/jornadas/1').auth(token, { type: 'bearer' }).expect(404);
    await http()
      .get('/jornadas/1/historico')
      .auth(token, { type: 'bearer' })
      .expect(404);
    expect(historicoRepo.find).not.toHaveBeenCalled();
    jornadaRepo.findOneBy.mockResolvedValue(registro);
    historicoRepo.find.mockResolvedValue([]);
    await http()
      .get('/jornadas/1/historico')
      .auth(token, { type: 'bearer' })
      .expect(200, []);
  });
  it('não expõe alteração livre de status, exclusão ou edição de histórico', async () => {
    await http()
      .patch('/jornadas/1')
      .auth(token, { type: 'bearer' })
      .send({ status: 'PAGO' })
      .expect(404);
    await http()
      .delete('/jornadas/1')
      .auth(token, { type: 'bearer' })
      .expect(404);
    await http()
      .post('/jornadas/1/historico')
      .auth(token, { type: 'bearer' })
      .send({ acao: 'PAGO' })
      .expect(404);
  });
});
