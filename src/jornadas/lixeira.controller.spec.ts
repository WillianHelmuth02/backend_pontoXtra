import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { DataSource, In, IsNull, Not } from 'typeorm';
import request from 'supertest';
import { AuthService } from '../auth/auth.service.js';
import { AcessoGuard } from '../auth/acesso.guard.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { Jornada, STATUS_JORNADA } from './jornada.entity.js';
import { HistoricoJornada } from './historico-jornada.entity.js';
import { LixeiraService } from './lixeira.service.js';
import { LixeiraController } from './lixeira.controller.js';
import { JornadasService } from './jornadas.service.js';
import { JornadasController } from './jornadas.controller.js';

// HTTP, guard e services reais; persistência simulada. Integração MySQL em script próprio.
describe('Lixeira: seleção, restauração e exclusão definitiva', () => {
  let app: INestApplication;
  let perfil: string;
  let ativo: boolean;
  let linhas: Map<string, Jornada>;
  const agora = new Date('2026-10-22T18:00:00Z');
  const auth = { autenticar: vi.fn() };
  const repo = { find: vi.fn(), findOneBy: vi.fn(), update: vi.fn() };
  const historico = { find: vi.fn(), create: vi.fn(), save: vi.fn() };
  const usuarios = { find: vi.fn() };
  const manager = {
    findOne: vi.fn(),
    query: vi.fn(),
    getRepository: vi.fn(),
    delete: vi.fn(),
  };
  const banco = { transaction: vi.fn(), getRepository: vi.fn() };
  const chamada = (acao: 'enviar' | 'restaurar' | 'excluir', ids = ['1']) => {
    const req =
      acao === 'excluir'
        ? request(app.getHttpServer()).delete('/jornadas/lixeira')
        : request(app.getHttpServer()).post(`/jornadas/lixeira/${acao}`);
    return req.auth('t'.repeat(43), { type: 'bearer' }).send({ ids });
  };
  const get = (url = '/jornadas/lixeira') =>
    request(app.getHttpServer())
      .get(url)
      .auth('t'.repeat(43), { type: 'bearer' });
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [LixeiraController, JornadasController],
      providers: [
        LixeiraService,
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
    perfil = 'OPERACIONAL';
    ativo = true;
    linhas = new Map(
      ['1', '2', '3', '4'].map((id) => [
        id,
        Object.assign(new Jornada(), {
          id,
          criada_por: id === '2' ? '99' : '7',
          status: id === '3' ? 'EM_ANDAMENTO' : 'CANCELADO',
          entrada_em: null,
          inicio_intervalo_em: null,
          fim_intervalo_em: null,
          saida_em: null,
          excluida_em: id === '4' ? agora : null,
          excluida_por: id === '4' ? '7' : null,
        }),
      ]),
    );
    auth.autenticar.mockImplementation(async () => ({
      id: '7',
      perfil,
      ativo: true,
    }));
    manager.findOne.mockImplementation(
      async (entity: unknown, options: { where: { id: string } }) =>
        entity === Usuario
          ? { id: '7', perfil, ativo }
          : (linhas.get(options.where.id) ?? null),
    );
    manager.query.mockResolvedValue([{ agora }]);
    manager.getRepository.mockImplementation((entity: unknown) =>
      entity === Jornada ? repo : historico,
    );
    banco.getRepository.mockImplementation((entity: unknown) => {
      if (entity === Usuario) return usuarios;
      return entity === Jornada ? repo : historico;
    });
    usuarios.find.mockResolvedValue([
      { id: '7', nome: 'Pessoa Operacional', perfil: 'OPERACIONAL' },
    ]);
    banco.transaction.mockImplementation(
      async (fn: (m: typeof manager) => Promise<unknown>) => fn(manager),
    );
    repo.update.mockImplementation(
      async (id: string, patch: Partial<Jornada>) => {
        Object.assign(linhas.get(id)!, patch);
        return { affected: 1 };
      },
    );
    repo.find.mockResolvedValue([]);
    repo.findOneBy.mockResolvedValue(linhas.get('4'));
    historico.find.mockResolvedValue([
      { acao: 'CANCELAMENTO', usuario_id: '7' },
    ]);
    historico.create.mockImplementation((v: unknown) => v);
    historico.save.mockResolvedValue({ id: '1' });
    manager.delete.mockResolvedValue({ affected: 1 });
  });
  afterAll(async () => {
    await app.close();
  });

  it.each(['enviar', 'restaurar', 'excluir'] as const)(
    '%s exige autenticação',
    async (acao) => {
      const req =
        acao === 'excluir'
          ? request(app.getHttpServer()).delete('/jornadas/lixeira')
          : request(app.getHttpServer()).post(`/jornadas/lixeira/${acao}`);
      await req.send({ ids: ['1'] }).expect(401);
      expect(banco.transaction).not.toHaveBeenCalled();
    },
  );
  it.each(['OPERACIONAL', 'RH', 'ADMINISTRADOR'])(
    '%s consulta a lixeira compartilhada e o histórico de jornada alheia',
    async (p) => {
      perfil = p;
      linhas.get('4')!.criada_por = '99';
      repo.find.mockResolvedValue([linhas.get('4')]);
      const lista = await get().expect(200);
      expect(repo.find).toHaveBeenCalledWith({
        where: { excluida_em: Not(IsNull()) },
        order: { excluida_em: 'DESC', id: 'DESC' },
      });
      expect(lista.body[0].criada_por).toBe('99');
      expect(lista.body[0].excluida_por_usuario).toEqual({
        nome: 'Pessoa Operacional',
        perfil: 'OPERACIONAL',
      });
      const detalhes = await get('/jornadas/lixeira/4').expect(200);
      expect(detalhes.body.historico[0].autor).toEqual(
        lista.body[0].excluida_por_usuario,
      );
      expect(repo.findOneBy).toHaveBeenCalledWith({
        id: '4',
        excluida_em: Not(IsNull()),
      });
      repo.findOneBy.mockResolvedValue(null);
      await get('/jornadas/lixeira/2').expect(404);
    },
  );
  it.each(['OPERACIONAL', 'RH', 'ADMINISTRADOR'])(
    '%s envia cancelada própria à lixeira e preserva auditoria',
    async (p) => {
      perfil = p;
      const res = await chamada('enviar').expect(201);
      expect(res.body).toMatchObject({ quantidade: 1, acao: 'EXCLUSAO' });
      expect(linhas.get('1')?.excluida_em).toEqual(agora);
      expect(historico.save).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'EXCLUSAO',
          usuario_id: '7',
          jornada_id: '1',
        }),
      );
      expect(manager.delete).not.toHaveBeenCalled();
    },
  );
  it('RH gerencia cancelada alheia, sem alterar sua autoria', async () => {
    perfil = 'RH';
    await chamada('enviar', ['2']).expect(201);
    expect(linhas.get('2')?.criada_por).toBe('99');
  });
  it.each(['OPERACIONAL', 'ADMINISTRADOR'])(
    '%s não envia cancelada alheia',
    async (p) => {
      perfil = p;
      await chamada('enviar', ['2']).expect(403);
      expect(repo.update).not.toHaveBeenCalled();
    },
  );
  it('restaurar devolve como CANCELADO e audita; não reabre execução', async () => {
    await chamada('restaurar', ['4']).expect(201);
    expect(linhas.get('4')).toMatchObject({
      status: 'CANCELADO',
      excluida_em: null,
      excluida_por: null,
    });
    expect(historico.save).toHaveBeenCalledWith(
      expect.objectContaining({ acao: 'RESTAURACAO' }),
    );
  });
  it('purga apaga histórico e jornada nessa ordem, sem criar snapshot persistente', async () => {
    await chamada('excluir', ['4']).expect(200);
    expect(manager.delete.mock.calls).toEqual([
      [HistoricoJornada, { jornada_id: In(['4']) }],
      [Jornada, { id: In(['4']) }],
    ]);
    expect(historico.save).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('nega restauração de jornada alheia ao Operacional', async () => {
    linhas.get('4')!.criada_por = '99';
    await chamada('restaurar', ['4']).expect(403);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('ADM pode excluir definitivamente jornada alheia', async () => {
    perfil = 'ADMINISTRADOR';
    linhas.get('4')!.criada_por = '99';
    await chamada('excluir', ['4']).expect(200);
    expect(manager.delete).toHaveBeenCalledTimes(2);
  });
  it.each(['OPERACIONAL', 'RH'])(
    '%s recebe aviso e não apaga nenhuma jornada de um lote com autoria alheia',
    async (p) => {
      perfil = p;
      linhas.get('4')!.criada_por = '99';
      linhas.get('1')!.excluida_em = agora;
      const res = await chamada('excluir', ['1', '4']).expect(403);
      expect(res.body.message).toBe(
        'Somente quem criou a jornada ou um ADM pode excluí-la definitivamente.',
      );
      expect(manager.delete).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    },
  );
  it.each(['restaurar', 'excluir'] as const)(
    '%s exige passagem pela lixeira',
    async (acao) => {
      await chamada(acao).expect(409);
      expect(manager.delete).not.toHaveBeenCalled();
    },
  );
  it('envio repetido não repete auditoria', async () => {
    await chamada('enviar').expect(201);
    await chamada('enviar').expect(409);
    expect(historico.save).toHaveBeenCalledOnce();
  });
  it('lote misto é rejeitado antes de escrever qualquer registro', async () => {
    await chamada('enviar', ['1', '3']).expect(409);
    expect(repo.update).not.toHaveBeenCalled();
    expect(historico.save).not.toHaveBeenCalled();
  });
  it('lote com ID inexistente é rejeitado antes da primeira escrita', async () => {
    await chamada('enviar', ['1', '999']).expect(404);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it.each(STATUS_JORNADA.filter((s) => s !== 'CANCELADO'))(
    'não apaga registro %s mesmo que esteja marcado como lixeira',
    async (status) => {
      linhas.get('4')!.status = status;
      await chamada('excluir', ['4']).expect(409);
      expect(manager.delete).not.toHaveBeenCalled();
    },
  );
  it.each([
    'entrada_em',
    'inicio_intervalo_em',
    'fim_intervalo_em',
    'saida_em',
  ] as const)('não apaga cancelada com marcação %s', async (campo) => {
    linhas.get('4')![campo] = agora;
    await chamada('excluir', ['4']).expect(409);
    expect(manager.delete).not.toHaveBeenCalled();
  });
  it('revalida usuário ativo na transação', async () => {
    ativo = false;
    await chamada('enviar').expect(403);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('ordena os locks por ID exato, incluindo BIGINT acima de number', async () => {
    linhas.set(
      '9007199254740993',
      Object.assign(new Jornada(), linhas.get('1'), { id: '9007199254740993' }),
    );
    await chamada('enviar', ['9007199254740993', '1']).expect(201);
    expect(
      manager.findOne.mock.calls
        .filter(([entity]) => entity === Jornada)
        .map(([, options]) => options.where.id),
    ).toEqual(['1', '9007199254740993']);
  });
  it('falha na segunda exclusão rejeita a mesma transação que remove os filhos', async () => {
    manager.delete
      .mockResolvedValueOnce({ affected: 1 })
      .mockRejectedValueOnce(new Error('Falha de banco'));
    await chamada('excluir', ['4']).expect(500);
    await expect(banco.transaction.mock.results[0].value).rejects.toThrow(
      'Falha de banco',
    );
  });
  it.each([
    {},
    { ids: [] },
    { ids: ['1', '1'] },
    { ids: [1] },
    { ids: ['0'] },
    { ids: ['01'] },
    { ids: ['18446744073709551616'] },
    { ids: ['1'], criada_por: '7' },
    { ids: Array.from({ length: 51 }, (_, i) => String(i + 1)) },
  ])('valida lote antes da transação: %j', async (body) => {
    await request(app.getHttpServer())
      .delete('/jornadas/lixeira')
      .auth('t'.repeat(43), { type: 'bearer' })
      .send(body)
      .expect(400);
    expect(banco.transaction).not.toHaveBeenCalled();
  });
});
