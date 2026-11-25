import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import request from 'supertest';
import { AcessoGuard } from '../auth/acesso.guard.js';
import { AuthService } from '../auth/auth.service.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import type { Jornada } from '../jornadas/jornada.entity.js';
import { avisarJornada, AVISOS, destinatarios } from './avisos.js';
import { NotificacoesController } from './notificacoes.controller.js';
import {
  NotificacoesService,
  dispositivoValido,
  idValido,
} from './notificacoes.service.js';
import { PushService, avisoAtual } from './push.service.js';

describe('Contratos e destinatários dos avisos', () => {
  it.each(['0', '-1', '1 OR 1', '18446744073709551616', '', '1.2'])(
    'recusa ID %s',
    (id) => expect(idValido(id)).toBe(false),
  );
  it('preserva BIGINT sem converter para Number', () =>
    expect(idValido('18446744073709551615')).toBe(true));
  it.each([
    null,
    [],
    {},
    { token: 'x', plataforma: 'android' },
    { token: 'ExpoPushToken[abc]', plataforma: 'web' },
    { token: 'ExpoPushToken[abc]', plataforma: 'android', usuario_id: '2' },
  ])('recusa dispositivo inválido %j', (body) =>
    expect(() => dispositivoValido(body)).toThrow(),
  );
  it('remove autor, inativos e duplicados', () =>
    expect(
      destinatarios(
        [
          { id: '1', ativo: true },
          { id: '2', ativo: true },
          { id: '2', ativo: true },
          { id: '3', ativo: false },
        ] as Usuario[],
        '1',
      ),
    ).toEqual(['2']));
  it.each(Object.keys(AVISOS))(
    'grava aviso e fila na transação para %s',
    async (acao) => {
      const manager = {
        find: vi.fn().mockResolvedValue([{ id: '2', ativo: true }]),
        query: vi.fn().mockResolvedValue({ insertId: '9007199254740993' }),
      };
      await avisarJornada(
        manager as unknown as EntityManager,
        { id: '7', criada_por: '1' } as Jornada,
        acao,
        '1',
      );
      expect(manager.query).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining('INSERT INTO notificacoes'),
        expect.arrayContaining(['2', '7']),
      );
      expect(manager.query).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('INSERT INTO entregas_push'),
        ['9007199254740993', '2'],
      );
    },
  );
  it('propaga falha de persistência para reverter a operação da jornada', async () => {
    const manager = {
      find: vi.fn().mockResolvedValue([{ id: '2', ativo: true }]),
      query: vi.fn().mockRejectedValue(new Error('BD')),
    };
    await expect(
      avisarJornada(
        manager as unknown as EntityManager,
        { id: '7' } as Jornada,
        'SAIDA',
        '1',
      ),
    ).rejects.toThrow('BD');
  });
  it('não gera aprovação inicial ao criar no fluxo antigo', async () => {
    const manager = { find: vi.fn(), query: vi.fn() };
    await avisarJornada(
      manager as unknown as EntityManager,
      {} as Jornada,
      'CRIACAO',
      '1',
    );
    expect(manager.find).not.toHaveBeenCalled();
  });
});

describe('Notificações HTTP autenticadas e propriedade', () => {
  let app: INestApplication;
  const query = vi.fn();
  const banco = {
    query,
    transaction: vi.fn(
      async (fn: (m: { query: typeof query }) => Promise<void>) =>
        fn({ query }),
    ),
  };
  const auth = { autenticar: vi.fn() };
  const token = 't'.repeat(43);
  const http = () => request(app.getHttpServer());
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [NotificacoesController],
      providers: [
        NotificacoesService,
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
    query.mockReset();
    auth.autenticar.mockResolvedValue({ id: '8', perfil: 'RH', ativo: true });
  });
  it('recusa requisição sem sessão', async () => {
    await http().get('/notificacoes').expect(401);
    expect(query).not.toHaveBeenCalled();
  });
  it('lista avisos do destinatário com prestador e data da jornada, sem itens da lixeira', async () => {
    const aviso = {
      id: '12',
      jornada_id: '45',
      prestador_nome: 'Ana Lima',
      data_jornada: '2026-11-24',
    };
    query
      .mockResolvedValueOnce([aviso])
      .mockResolvedValueOnce([{ total: '1' }]);
    const res = await http()
      .get('/notificacoes')
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(res.body.nao_lidas).toBe(1);
    expect(res.body.itens).toEqual([aviso]);
    expect(query.mock.calls[0][0]).toContain('p.nome AS prestador_nome');
    expect(query.mock.calls[0][0]).toContain("DATE_FORMAT(j.data_jornada, '%Y-%m-%d') AS data_jornada");
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('j.excluida_em IS NULL'),
      ['8'],
    );
    expect(res.headers['cache-control']).toBe('no-store');
  });
  it('limita página e devolve cursor', async () => {
    query
      .mockResolvedValueOnce(
        Array.from({ length: 51 }, (_, i) => ({ id: String(99 - i) })),
      )
      .mockResolvedValueOnce([{ total: '80' }]);
    const res = await http()
      .get('/notificacoes?antes=100')
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(res.body.itens).toHaveLength(50);
    expect(res.body.proximo).toBe('50');
    expect(query.mock.calls[0][1]).toEqual(['8', '100']);
  });
  it.each(['?antes=0', '?antes[]=1', '?usuario_id=9'])(
    'recusa filtro forjado %s',
    async (url) => {
      await http()
        .get(`/notificacoes${url}`)
        .auth(token, { type: 'bearer' })
        .expect(400);
      expect(query).not.toHaveBeenCalled();
    },
  );
  it('não marca aviso alheio', async () => {
    query.mockResolvedValueOnce({ affectedRows: 0 }).mockResolvedValueOnce([]);
    await http()
      .patch('/notificacoes/1/lida')
      .auth(token, { type: 'bearer' })
      .expect(404);
    expect(query.mock.calls[0][1]).toEqual(['1', '8']);
  });
  it('registra token para usuário da sessão', async () => {
    query
      .mockResolvedValueOnce([{ id: '8' }])
      .mockResolvedValueOnce([{ total: '0' }])
      .mockResolvedValueOnce({});
    await http()
      .post('/notificacoes/dispositivo')
      .auth(token, { type: 'bearer' })
      .send({ token: 'ExpoPushToken[abc]', plataforma: 'android' })
      .expect(204);
    expect(query.mock.calls[2][1]).toEqual([
      '8',
      'ExpoPushToken[abc]',
      'android',
    ]);
  });
  it('aplica limite de dez aparelhos', async () => {
    query
      .mockResolvedValueOnce([{ id: '8' }])
      .mockResolvedValueOnce([{ total: '10' }]);
    await http()
      .post('/notificacoes/dispositivo')
      .auth(token, { type: 'bearer' })
      .send({ token: 'ExpoPushToken[abc]', plataforma: 'android' })
      .expect(409);
    expect(query).toHaveBeenCalledTimes(2);
  });
  it('desativa apenas token da conta atual', async () => {
    query.mockResolvedValue({});
    await http()
      .delete('/notificacoes/dispositivo')
      .auth(token, { type: 'bearer' })
      .send({ token: 'ExpoPushToken[abc]', plataforma: 'android' })
      .expect(204);
    expect(query.mock.calls[0][1]).toEqual(['8', 'ExpoPushToken[abc]']);
  });
});

describe('Fila push com HTTP simulado', () => {
  const entrega = {
    id: '1',
    notificacao_id: '2',
    dispositivo_id: '3',
    ticket_id: null as string | null,
    tentativas: 0,
  };
  const destino = {
    usuario_id: '8',
    expo_push_token: 'ExpoPushToken[abc]',
    titulo: 'Aviso',
    mensagem: 'Mensagem',
    jornada_id: '9',
    tipo: 'PAGAMENTO_PENDENTE',
    status: 'AGUARDANDO_AUTORIZACAO',
  };
  let query: ReturnType<typeof vi.fn>;
  let fetchMock: ReturnType<typeof vi.fn>;
  let worker: PushService;
  beforeEach(() => {
    query = vi.fn().mockResolvedValue({});
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    worker = new PushService({
      query,
      transaction: async (
        fn: (m: { query: typeof query }) => Promise<unknown>,
      ) => fn({ query }),
    } as unknown as DataSource);
  });
  afterEach(() => {
    worker.onModuleDestroy();
    vi.unstubAllGlobals();
  });
  const preparar = (
    ticket: string | null = null,
    destinos: object[] = [destino],
    tentativas = 0,
  ) =>
    query
      .mockResolvedValueOnce([{ ...entrega, ticket_id: ticket, tentativas }])
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(destinos);
  it('não envia com fila vazia', async () => {
    query.mockResolvedValueOnce([]);
    await worker.processar();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('grava ticket, sem declarar entrega ao celular', async () => {
    preparar();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { status: 'ok', id: 'ticket' } }),
    });
    await worker.processar();
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("estado='AGUARDANDO_RECIBO'"),
      ['ticket', '1'],
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).data).toEqual({
      usuarioId: '8',
      jornadaId: '9',
      notificacaoId: '2',
    });
  });
  it('consulta recibo e confirma entrega ao provedor', async () => {
    preparar('ticket');
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { ticket: { status: 'ok' } } }),
    });
    await worker.processar();
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      'CONFIRMADO',
      null,
      '1',
    ]);
  });
  it('desativa token inválido sem afetar outra conta', async () => {
    preparar();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { status: 'error', details: { error: 'DeviceNotRegistered' } },
      }),
    });
    await worker.processar();
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE dispositivos_notificacao'),
      ['3', '8', 'ExpoPushToken[abc]'],
    );
  });
  it('não envia para dispositivo desativado, reassociado, usuário inativo ou jornada removida', async () => {
    preparar(null, []);
    await worker.processar();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      'DESCARTADO',
      null,
      '1',
    ]);
  });
  it('suprime pendência que já foi decidida', async () => {
    preparar(null, [{ ...destino, status: 'AUTORIZADO' }]);
    await worker.processar();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('repete falha temporária e limita tentativas', async () => {
    preparar(null, [destino], 2);
    fetchMock.mockRejectedValue(new Error('segredo que não pode persistir'));
    await worker.processar();
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      'FALHOU',
      'ENVIO_INDISPONIVEL',
      '1',
    ]);
  });
  it('preserva recibo pendente sem reenviar push', async () => {
    preparar('ticket');
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: {} }) });
    await worker.processar();
    expect(fetchMock.mock.calls[0][0]).toContain('getReceipts');
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('INTERVAL 1 HOUR'),
      ['1'],
    );
  });
  it('identifica pendências iniciais futuras', () =>
    expect(avisoAtual('REALIZACAO_PENDENTE', 'REALIZACAO_REJEITADA')).toBe(
      false,
    ));
});
