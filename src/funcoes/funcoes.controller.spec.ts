import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';
import request from 'supertest';
import { Funcao } from './funcao.entity.js';
import { FuncoesController } from './funcoes.controller.js';
import { FuncoesService } from './funcoes.service.js';

// Exercita HTTP, pipes e service; o repository simulado não acessa o MySQL.
describe('API de funções', () => {
  let app: INestApplication;
  const registro = {
    id: '1',
    nome: 'Cozinheiro',
    valor_hora: '25.50',
    ativo: true,
  };
  const repo = {
    create: vi.fn((value: Partial<Funcao>) => value),
    save: vi.fn(),
    find: vi.fn(),
    findOneBy: vi.fn(),
    update: vi.fn(),
  };
  const duplicidade = () =>
    new QueryFailedError(
      'SQL',
      [],
      Object.assign(new Error(), { code: 'ER_DUP_ENTRY' }),
    );

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [FuncoesController],
      providers: [
        FuncoesService,
        { provide: getRepositoryToken(Funcao), useValue: repo },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => {
    vi.resetAllMocks();
    repo.create.mockImplementation((value: Partial<Funcao>) => value);
    repo.save.mockImplementation((value: Partial<Funcao>) =>
      Promise.resolve({ id: '1', ...value }),
    );
    repo.findOneBy.mockResolvedValue({ ...registro });
    repo.find.mockResolvedValue([registro]);
    repo.update.mockResolvedValue({ affected: 1 });
  });
  afterAll(async () => {
    await app.close();
  });

  it.each([
    [25.5, '25.50'],
    ['25.50', '25.50'],
    [1, '1.00'],
    ['0.01', '0.01'],
    ['99999999.99', '99999999.99'],
  ])('cria ativa, normaliza nome e valor %s', async (entrada, esperado) => {
    const res = await request(app.getHttpServer())
      .post('/funcoes')
      .send({ nome: '  Cozinheiro  ', valor_hora: entrada })
      .expect(201);
    expect(res.body).toEqual({ ...registro, valor_hora: esperado });
    expect(repo.save).toHaveBeenCalledWith({
      nome: 'Cozinheiro',
      valor_hora: esperado,
      ativo: true,
    });
  });

  it.each([
    0,
    -1,
    0.001,
    100000000,
    '25,50',
    '1.234',
    '1e2',
    '',
    ' ',
    '01.00',
    null,
    true,
    {},
    [],
  ])(
    'rejeita valor_hora inválido %j no cadastro e na edição',
    async (valor_hora) => {
      await request(app.getHttpServer())
        .post('/funcoes')
        .send({ nome: 'Cozinheiro', valor_hora })
        .expect(400);
      await request(app.getHttpServer())
        .patch('/funcoes/1')
        .send({ valor_hora })
        .expect(400);
      expect(repo.save).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    },
  );

  it.each([
    {},
    { nome: 'Cozinheiro' },
    { valor_hora: 25 },
    { nome: '', valor_hora: 25 },
    { nome: null, valor_hora: 25 },
    { nome: 'x'.repeat(101), valor_hora: 25 },
    { nome: 'Cozinheiro', valor_hora: 25, ativo: false },
    { nome: 'Cozinheiro', valor_hora: 25, id: '2' },
  ])('rejeita cadastro inválido %j', async (body) => {
    await request(app.getHttpServer()).post('/funcoes').send(body).expect(400);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('lista com e sem filtro, ordenando por nome e ID', async () => {
    for (const ativo of [undefined, true, false]) {
      const path = ativo === undefined ? '/funcoes' : `/funcoes?ativo=${ativo}`;
      await request(app.getHttpServer()).get(path).expect(200, [registro]);
      expect(repo.find).toHaveBeenLastCalledWith({
        where: ativo === undefined ? {} : { ativo },
        order: { nome: 'ASC', id: 'ASC' },
      });
    }
    await request(app.getHttpServer()).get('/funcoes?ativo=outro').expect(400);
  });

  it('preserva IDs BIGINT em texto na consulta e resposta', async () => {
    const id = '9007199254740993';
    repo.findOneBy.mockResolvedValue({ ...registro, id });
    await request(app.getHttpServer())
      .get(`/funcoes/${id}`)
      .expect(200, { ...registro, id });
    expect(repo.findOneBy).toHaveBeenCalledWith({ id });
  });
  it.each(['0', '-1', '01', 'abc', '18446744073709551616'])(
    'rejeita ID %s',
    async (id) => {
      await request(app.getHttpServer()).get(`/funcoes/${id}`).expect(400);
      expect(repo.findOneBy).not.toHaveBeenCalled();
    },
  );

  it('retorna 404 em consulta, edição e desativação de função ausente', async () => {
    repo.findOneBy.mockResolvedValue(null);
    await request(app.getHttpServer()).get('/funcoes/1').expect(404);
    await request(app.getHttpServer())
      .patch('/funcoes/1')
      .send({ nome: 'Outro' })
      .expect(404);
    await request(app.getHttpServer())
      .patch('/funcoes/1/desativar')
      .expect(404);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('retorna 409 para nome duplicado no cadastro e na edição', async () => {
    repo.save.mockRejectedValueOnce(duplicidade());
    await request(app.getHttpServer())
      .post('/funcoes')
      .send({ nome: 'Cozinheiro', valor_hora: 25 })
      .expect(409);
    repo.update.mockRejectedValueOnce(duplicidade());
    await request(app.getHttpServer())
      .patch('/funcoes/1')
      .send({ nome: 'Outro' })
      .expect(409);
  });

  it('altera só valor_hora e retorna a leitura atualizada', async () => {
    repo.findOneBy
      .mockResolvedValueOnce(registro)
      .mockResolvedValueOnce({ ...registro, valor_hora: '30.00' });
    await request(app.getHttpServer())
      .patch('/funcoes/1')
      .send({ valor_hora: 30 })
      .expect(200, { ...registro, valor_hora: '30.00' });
    expect(repo.update).toHaveBeenCalledWith('1', { valor_hora: '30.00' });
  });

  it('desativa sem excluir e permite reativar', async () => {
    repo.findOneBy
      .mockResolvedValueOnce(registro)
      .mockResolvedValueOnce({ ...registro, ativo: false });
    await request(app.getHttpServer())
      .patch('/funcoes/1/desativar')
      .expect(200, { ...registro, ativo: false });
    expect(repo.update).toHaveBeenLastCalledWith('1', { ativo: false });
    await request(app.getHttpServer())
      .patch('/funcoes/1')
      .send({ ativo: true })
      .expect(200, registro);
    expect(repo.update).toHaveBeenLastCalledWith('1', { ativo: true });
  });

  it.each([{}, { ativo: 'false' }, { nome: null }, { id: '2' }])(
    'rejeita edição inválida %j',
    async (body) => {
      await request(app.getHttpServer())
        .patch('/funcoes/1')
        .send(body)
        .expect(400);
      expect(repo.update).not.toHaveBeenCalled();
    },
  );
});
