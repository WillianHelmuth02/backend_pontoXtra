import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';
import request from 'supertest';
import { Setor } from './setor.entity.js';
import { SetoresController } from './setores.controller.js';
import { SetoresService } from './setores.service.js';

describe('API de setores', () => {
  let app: INestApplication;
  const repo = {
    create: vi.fn((value: Partial<Setor>) => value),
    save: vi.fn(),
    find: vi.fn(),
    findOneBy: vi.fn(),
    update: vi.fn(),
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SetoresController],
      providers: [
        SetoresService,
        { provide: getRepositoryToken(Setor), useValue: repo },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    repo.save.mockResolvedValue({ id: '1', nome: 'Cozinha', ativo: true });
    repo.findOneBy.mockResolvedValue({ id: '1', nome: 'Cozinha', ativo: true });
    repo.find.mockResolvedValue([]);
    repo.update.mockResolvedValue({ affected: 1 });
  });
  afterAll(async () => {
    await app.close();
  });

  it('cria ativo e remove espaços externos do nome', async () => {
    await request(app.getHttpServer())
      .post('/setores')
      .send({ nome: '  Cozinha  ' })
      .expect(201);
    expect(repo.save).toHaveBeenCalledWith({ nome: 'Cozinha', ativo: true });
  });
  it.each([
    { nome: ' ' },
    { nome: null },
    { nome: 'x'.repeat(101) },
    { nome: 'Cozinha', id: '5' },
    { nome: 'Cozinha', ativo: false },
    {},
  ])('rejeita cadastro inválido %j sem gravar', async (body) => {
    await request(app.getHttpServer()).post('/setores').send(body).expect(400);
    expect(repo.save).not.toHaveBeenCalled();
  });
  it('retorna 409 quando o banco rejeita nome duplicado', async () => {
    repo.save.mockRejectedValueOnce(
      new QueryFailedError(
        'INSERT',
        [],
        Object.assign(new Error(), { code: 'ER_DUP_ENTRY' }),
      ),
    );
    await request(app.getHttpServer())
      .post('/setores')
      .send({ nome: 'Cozinha' })
      .expect(409);
  });
  it('filtra inativos sem converter false em true', async () => {
    await request(app.getHttpServer()).get('/setores?ativo=false').expect(200);
    expect(repo.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ativo: false } }),
    );
    await request(app.getHttpServer())
      .get('/setores?ativo=qualquer')
      .expect(400);
  });
  it('preserva IDs maiores que a precisão de number', async () => {
    await request(app.getHttpServer())
      .get('/setores/9007199254740993')
      .expect(200);
    expect(repo.findOneBy).toHaveBeenCalledWith({ id: '9007199254740993' });
  });
  it.each(['0', '-1', 'abc', '18446744073709551616'])(
    'rejeita ID %s',
    async (id) => {
      await request(app.getHttpServer()).get(`/setores/${id}`).expect(400);
    },
  );
  it('retorna 404 para setor inexistente', async () => {
    repo.findOneBy.mockResolvedValueOnce(null);
    await request(app.getHttpServer()).get('/setores/1').expect(404);
  });
  it('desativa sem excluir o registro', async () => {
    await request(app.getHttpServer())
      .patch('/setores/1/desativar')
      .expect(200);
    expect(repo.update).toHaveBeenCalledWith('1', { ativo: false });
  });
  it('atualiza somente os campos enviados e permite reativação', async () => {
    await request(app.getHttpServer())
      .patch('/setores/1')
      .send({ ativo: true })
      .expect(200);
    expect(repo.update).toHaveBeenCalledWith('1', { ativo: true });
  });
  it.each([{}, { ativo: 'false' }, { nome: null }, { id: '2' }])(
    'rejeita edição inválida %j',
    async (body) => {
      await request(app.getHttpServer())
        .patch('/setores/1')
        .send(body)
        .expect(400);
      expect(repo.update).not.toHaveBeenCalled();
    },
  );
});
