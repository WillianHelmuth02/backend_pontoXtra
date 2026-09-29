import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';
import request from 'supertest';
import { Prestador } from './prestador.entity.js';
import { PrestadoresController } from './prestadores.controller.js';
import { PrestadoresService } from './prestadores.service.js';

// Testes das rotas, validações e service. Não acessam nem gravam no MySQL.
describe('API de prestadores', () => {
  let app: INestApplication;
  const entrada = { nome: 'Ana Silva', documento: '00123456789' };
  const registro = {
    id: '1',
    ...entrada,
    telefone: null,
    email: null,
    ativo: true,
    criado_em: new Date('2026-09-28T12:00:00.000Z'),
    atualizado_em: new Date('2026-09-28T12:00:00.000Z'),
  };
  const jsonRegistro = JSON.parse(JSON.stringify(registro)) as Record<
    string,
    unknown
  >;
  const repo = {
    create: vi.fn((value: Partial<Prestador>) => value),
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
      controllers: [PrestadoresController],
      providers: [
        PrestadoresService,
        { provide: getRepositoryToken(Prestador), useValue: repo },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => {
    vi.resetAllMocks();
    repo.create.mockImplementation((value: Partial<Prestador>) => value);
    repo.save.mockImplementation((value: Partial<Prestador>) =>
      Promise.resolve({ id: '1', ...value }),
    );
    repo.findOneBy.mockResolvedValue({ ...registro });
    repo.find.mockResolvedValue([registro]);
    repo.update.mockResolvedValue({ affected: 1 });
  });
  afterAll(async () => {
    await app.close();
  });

  it('cria ativo, normaliza espaços, preserva zeros do documento e retorna datas do banco', async () => {
    await request(app.getHttpServer())
      .post('/prestadores')
      .send({ nome: '  Ana Silva  ', documento: ' 00123456789 ' })
      .expect(201, jsonRegistro);
    expect(repo.save).toHaveBeenCalledWith({
      ...entrada,
      telefone: null,
      email: null,
      ativo: true,
    });
    expect(repo.findOneBy).toHaveBeenCalledWith({ id: '1' });
  });

  it('aceita contatos opcionais e remove espaços externos', async () => {
    const contatos = {
      telefone: '+55 (11) 99999-9999',
      email: 'ana@example.com',
    };
    repo.findOneBy.mockResolvedValue({ ...registro, ...contatos });
    await request(app.getHttpServer())
      .post('/prestadores')
      .send({
        ...entrada,
        telefone: ` ${contatos.telefone} `,
        email: ` ${contatos.email} `,
      })
      .expect(201, { ...jsonRegistro, ...contatos });
    expect(repo.save).toHaveBeenCalledWith({
      ...entrada,
      ...contatos,
      ativo: true,
    });
  });

  it('aceita contatos explicitamente nulos no cadastro', async () => {
    await request(app.getHttpServer())
      .post('/prestadores')
      .send({ ...entrada, telefone: null, email: null })
      .expect(201);
    expect(repo.save).toHaveBeenCalledWith({
      ...entrada,
      telefone: null,
      email: null,
      ativo: true,
    });
  });

  it('aceita os limites das colunas e documento genérico', async () => {
    const body = {
      nome: 'a'.repeat(150),
      documento: 'D'.repeat(30),
      telefone: '1'.repeat(25),
      email: `${'a'.repeat(168)}@example.com`,
    };
    await request(app.getHttpServer())
      .post('/prestadores')
      .send(body)
      .expect(201);
    expect(repo.save).toHaveBeenCalledWith({ ...body, ativo: true });
  });

  it.each([{}, { nome: 'Ana' }, { documento: '001' }, []])(
    'rejeita cadastro incompleto ou corpo inválido %j',
    async (body) => {
      await request(app.getHttpServer())
        .post('/prestadores')
        .send(body)
        .expect(400);
      expect(repo.save).not.toHaveBeenCalled();
    },
  );

  it.each([
    { nome: '' },
    { nome: ' ' },
    { nome: null },
    { nome: 123 },
    { nome: 'a'.repeat(151) },
    { documento: '' },
    { documento: ' ' },
    { documento: null },
    { documento: 123 },
    { documento: 'd'.repeat(31) },
    { telefone: '' },
    { telefone: ' ' },
    { telefone: 123 },
    { telefone: '1'.repeat(26) },
    { email: '' },
    { email: 'ana' },
    { email: 'ana@dominio' },
    { email: 'a b@example.com' },
    { email: 'a@@example.com' },
    { email: 123 },
    { email: `${'a'.repeat(169)}@example.com` },
    { id: '2' },
    { criado_em: '2026-01-01' },
    { atualizado_em: '2026-01-01' },
    { desconhecido: true },
  ])(
    'rejeita campos inválidos %j no cadastro e edição sem gravar',
    async (campos) => {
      await request(app.getHttpServer())
        .post('/prestadores')
        .send({ ...entrada, ...campos })
        .expect(400);
      await request(app.getHttpServer())
        .patch('/prestadores/1')
        .send(campos)
        .expect(400);
      expect(repo.save).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    },
  );

  it.each([true, false, 'false', null])(
    'impede definir ativo no cadastro: %j',
    async (ativo) => {
      await request(app.getHttpServer())
        .post('/prestadores')
        .send({ ...entrada, ativo })
        .expect(400);
      expect(repo.save).not.toHaveBeenCalled();
    },
  );

  it('lista todos ou filtra ativos/inativos, com ordenação por nome e ID', async () => {
    for (const ativo of [undefined, true, false]) {
      const path =
        ativo === undefined ? '/prestadores' : `/prestadores?ativo=${ativo}`;
      await request(app.getHttpServer()).get(path).expect(200, [jsonRegistro]);
      expect(repo.find).toHaveBeenLastCalledWith({
        where: ativo === undefined ? {} : { ativo },
        order: { nome: 'ASC', id: 'ASC' },
      });
    }
    await request(app.getHttpServer())
      .get('/prestadores?ativo=outro')
      .expect(400);
  });

  it('retorna lista vazia quando não há resultados', async () => {
    repo.find.mockResolvedValue([]);
    await request(app.getHttpServer()).get('/prestadores').expect(200, []);
  });

  it.each(['9007199254740993', '18446744073709551615'])(
    'preserva o ID %s como string',
    async (id) => {
      repo.findOneBy.mockResolvedValue({ ...registro, id });
      await request(app.getHttpServer())
        .get(`/prestadores/${id}`)
        .expect(200, { ...jsonRegistro, id });
      expect(repo.findOneBy).toHaveBeenCalledWith({ id });
    },
  );

  it.each(['0', '-1', '01', 'abc', '1.5', '18446744073709551616'])(
    'rejeita ID %s nas rotas individuais',
    async (id) => {
      await request(app.getHttpServer()).get(`/prestadores/${id}`).expect(400);
      await request(app.getHttpServer())
        .patch(`/prestadores/${id}`)
        .send({ nome: 'Ana' })
        .expect(400);
      await request(app.getHttpServer())
        .patch(`/prestadores/${id}/desativar`)
        .expect(400);
      expect(repo.findOneBy).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    },
  );

  it('retorna 404 ao consultar, editar ou desativar um ID inexistente', async () => {
    repo.findOneBy.mockResolvedValue(null);
    await request(app.getHttpServer()).get('/prestadores/1').expect(404);
    await request(app.getHttpServer())
      .patch('/prestadores/1')
      .send({ nome: 'Ana' })
      .expect(404);
    await request(app.getHttpServer())
      .patch('/prestadores/1/desativar')
      .expect(404);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('retorna 409 para documento duplicado no cadastro e edição', async () => {
    repo.save.mockRejectedValueOnce(duplicidade());
    await request(app.getHttpServer())
      .post('/prestadores')
      .send(entrada)
      .expect(409);
    repo.update.mockRejectedValueOnce(duplicidade());
    await request(app.getHttpServer())
      .patch('/prestadores/1')
      .send({ documento: 'outro' })
      .expect(409);
  });

  it('atualiza os dados enviados e retorna as datas após a releitura', async () => {
    const campos = {
      nome: 'Ana Souza',
      documento: 'RG-001',
      telefone: '11999999999',
      email: 'ana@example.com',
    };
    const atualizado = {
      ...registro,
      ...campos,
      atualizado_em: new Date('2026-09-28T13:00:00.000Z'),
    };
    repo.findOneBy
      .mockResolvedValueOnce(registro)
      .mockResolvedValueOnce(atualizado);
    await request(app.getHttpServer())
      .patch('/prestadores/1')
      .send(campos)
      .expect(200, {
        ...jsonRegistro,
        ...campos,
        atualizado_em: '2026-09-28T13:00:00.000Z',
      });
    expect(repo.update).toHaveBeenCalledWith('1', campos);
  });

  it('altera somente nome sem sobrescrever contatos omitidos', async () => {
    await request(app.getHttpServer())
      .patch('/prestadores/1')
      .send({ nome: ' Ana Souza ' })
      .expect(200);
    expect(repo.update).toHaveBeenCalledWith('1', { nome: 'Ana Souza' });
  });

  it('limpa contatos com null sem alterar os demais campos', async () => {
    await request(app.getHttpServer())
      .patch('/prestadores/1')
      .send({ telefone: null, email: null })
      .expect(200);
    expect(repo.update).toHaveBeenCalledWith('1', {
      telefone: null,
      email: null,
    });
  });

  it('desativa, permite consultar o inativo e reativa sem excluir', async () => {
    repo.findOneBy.mockResolvedValue({ ...registro, ativo: false });
    await request(app.getHttpServer())
      .patch('/prestadores/1/desativar')
      .expect(200, { ...jsonRegistro, ativo: false });
    expect(repo.update).toHaveBeenLastCalledWith('1', { ativo: false });
    await request(app.getHttpServer())
      .get('/prestadores/1')
      .expect(200, { ...jsonRegistro, ativo: false });
    repo.findOneBy
      .mockResolvedValueOnce({ ...registro, ativo: false })
      .mockResolvedValueOnce(registro);
    await request(app.getHttpServer())
      .patch('/prestadores/1')
      .send({ ativo: true })
      .expect(200, jsonRegistro);
    expect(repo.update).toHaveBeenLastCalledWith('1', { ativo: true });
    await request(app.getHttpServer()).delete('/prestadores/1').expect(404);
  });

  it.each([{}, { ativo: 'false' }, { ativo: null }, { ativo: 0 }, []])(
    'rejeita edição inválida %j',
    async (body) => {
      await request(app.getHttpServer())
        .patch('/prestadores/1')
        .send(body)
        .expect(400);
      expect(repo.update).not.toHaveBeenCalled();
    },
  );
});
