import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { AcessoGuard } from '../auth/acesso.guard.js';
import { AuthService } from '../auth/auth.service.js';
import { STATUS_JORNADA } from '../jornadas/jornada.entity.js';
import { RelatoriosService } from './relatorios.service.js';
import { RelatoriosController } from './relatorios.controller.js';

// HTTP, guard, filtros e formatação reais; execução SQL simulada.
describe('Relatórios e totais', () => {
  let app: INestApplication;
  const auth = { autenticar: vi.fn() };
  const query = {
    andWhere: vi.fn(),
    leftJoin: vi.fn(),
    select: vi.fn(),
    addSelect: vi.fn(),
    orderBy: vi.fn(),
    addOrderBy: vi.fn(),
    offset: vi.fn(),
    limit: vi.fn(),
    groupBy: vi.fn(),
    addGroupBy: vi.fn(),
    getRawMany: vi.fn(),
  };
  const repo = { createQueryBuilder: vi.fn() };
  const banco = { getRepository: vi.fn() };
  const token = 't'.repeat(43);
  const http = () => request(app.getHttpServer());
  const get = (path: string) =>
    http().get(path).auth(token, { type: 'bearer' });
  const linha = {
    id: '9007199254740993',
    prestador_id: '9007199254740995',
    prestador_nome: 'Ana Silva',
    data_jornada: '2026-09-28',
    minutos_trabalhados: 420,
    valor_hora: '25.50',
    valor_calculado: '178.50',
    status: 'PAGO',
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [RelatoriosController],
      providers: [
        RelatoriosService,
        { provide: DataSource, useValue: banco },
        { provide: AuthService, useValue: auth },
        { provide: APP_GUARD, useClass: AcessoGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => {
    vi.resetAllMocks();
    auth.autenticar.mockResolvedValue({ id: '1', perfil: 'ADMINISTRADOR', ativo: true });
    for (const [nome, mock] of Object.entries(query))
      if (nome !== 'getRawMany') mock.mockReturnValue(query);
    query.getRawMany.mockResolvedValue([]);
    repo.createQueryBuilder.mockReturnValue(query);
    banco.getRepository.mockReturnValue(repo);
  });
  afterAll(async () => {
    await app.close();
  });
  it.each(['jornadas', 'totais'])('%s exige token', async (rota) => {
    await http().get(`/relatorios/${rota}`).expect(401);
    expect(banco.getRepository).not.toHaveBeenCalled();
  });
  it.each(['OPERACIONAL', 'RH', 'ADMINISTRADOR'])(
    'permite consultas ao perfil %s',
    async (perfil) => {
      auth.autenticar.mockResolvedValue({ id: '1', perfil, ativo: true });
      const esperado = perfil === 'ADMINISTRADOR' ? 200 : 403;
      for (const rota of ['jornadas', 'totais', 'distribuicoes'])
        await get('/relatorios/' + rota).expect(esperado);
      await get('/relatorios/pendencias-rh').expect(perfil === 'RH' ? 200 : 403);
      vi.clearAllMocks();
      await get('/relatorios/minhas?busca=ana&setor_id=2').expect(200);
      expect(query.andWhere).toHaveBeenCalledWith('j.criada_por = :criador', { criador: '1' });
      expect(query.andWhere).toHaveBeenCalledWith('j.setor_id = :setor_id', { setor_id: '2' });
      expect(query.andWhere).toHaveBeenCalledWith('LOCATE(:busca, p.nome) > 0', { busca: 'ana' });
      expect(query.addSelect.mock.calls.flat().join(' ')).not.toMatch(/valor_hora|valor_calculado/);
    },
  );
  it('retorna resumo com nome, IDs exatos e duração HH:MM', async () => {
    query.getRawMany.mockResolvedValue([linha]);
    const res = await get('/relatorios/jornadas').expect(200);
    expect(res.body).toEqual({
      pagina: 1,
      limite: 50,
      tem_proxima: false,
      itens: [{ ...linha, horas_trabalhadas: '07:00' }],
    });
    expect(query.select).toHaveBeenCalledWith('CAST(j.id AS CHAR)', 'id');
    expect(query.addSelect).toHaveBeenCalledWith('p.nome', 'prestador_nome');
    expect(query.addSelect).not.toHaveBeenCalledWith(
      'p.documento',
      expect.anything(),
    );
    expect(query.orderBy).toHaveBeenCalledWith('j.data_jornada', 'DESC');
    expect(query.addOrderBy).toHaveBeenCalledWith('j.id', 'DESC');
  });
  it('mantém null para jornada não calculada, distinguindo zero', async () => {
    query.getRawMany.mockResolvedValue([
      {
        ...linha,
        minutos_trabalhados: null,
        valor_calculado: null,
        status: 'EM_ANDAMENTO',
      },
      { ...linha, minutos_trabalhados: 0, valor_calculado: '0.00' },
    ]);
    const res = await get('/relatorios/jornadas').expect(200);
    expect(res.body.itens[0]).toMatchObject({
      horas_trabalhadas: null,
      valor_calculado: null,
    });
    expect(res.body.itens[1]).toMatchObject({
      horas_trabalhadas: '00:00',
      valor_calculado: '0.00',
    });
  });
  it('não limita a duração a 24 horas', async () => {
    query.getRawMany.mockResolvedValue([
      { ...linha, minutos_trabalhados: 1501 },
    ]);
    const res = await get('/relatorios/jornadas').expect(200);
    expect(res.body.itens[0].horas_trabalhadas).toBe('25:01');
  });
  it('pagina com um registro extra e preserva a ordem definida no banco', async () => {
    query.getRawMany.mockResolvedValue([
      linha,
      { ...linha, id: '2' },
      { ...linha, id: '1' },
    ]);
    const res = await get('/relatorios/jornadas?pagina=2&limite=2').expect(200);
    expect(res.body).toMatchObject({ pagina: 2, limite: 2, tem_proxima: true });
    expect(res.body.itens).toHaveLength(2);
    expect(query.offset).toHaveBeenCalledWith(2);
    expect(query.limit).toHaveBeenCalledWith(3);
  });
  it.each(['jornadas', 'totais'])(
    '%s combina filtros parametrizados e não filtra prestadores inativos',
    async (rota) => {
      await get(
        `/relatorios/${rota}?prestador_id=9007199254740993&status=REJEITADO&data_inicio=2026-09-01&data_fim=2026-09-30`,
      ).expect(200);
      expect(query.andWhere.mock.calls).toEqual([
        ['j.excluida_em IS NULL'],
        [
          'j.prestador_id = :prestador_id',
          { prestador_id: '9007199254740993' },
        ],
        ['j.status = :status', { status: 'REJEITADO' }],
        ['j.data_jornada >= :data_inicio', { data_inicio: '2026-09-01' }],
        ['j.data_jornada <= :data_fim', { data_fim: '2026-09-30' }],
      ]);
    },
  );
  it('totaliza por status, preenche grupos ausentes e calcula o total geral sem arredondar centavos', async () => {
    query.getRawMany.mockResolvedValue([
      {
        status: 'PAGO',
        quantidade: '2',
        sem_calculo: '0',
        minutos_trabalhados: '480',
        valor_calculado: '200.10',
      },
      {
        status: 'AUTORIZADO',
        quantidade: '1',
        sem_calculo: '0',
        minutos_trabalhados: '60',
        valor_calculado: '25.20',
      },
      {
        status: 'EM_ANDAMENTO',
        quantidade: '3',
        sem_calculo: '3',
        minutos_trabalhados: '0',
        valor_calculado: '0',
      },
    ]);
    const res = await get('/relatorios/totais').expect(200);
    expect(res.body.geral).toEqual({
      quantidade: '6',
      sem_calculo: '3',
      minutos_trabalhados: '540',
      horas_trabalhadas: '09:00',
      valor_calculado: '225.30',
    });
    expect(
      res.body.por_status.map((g: { status: string }) => g.status),
    ).toEqual(STATUS_JORNADA);
    expect(
      res.body.por_status.find(
        (g: { status: string }) => g.status === 'REJEITADO',
      ),
    ).toMatchObject({ quantidade: '0', valor_calculado: '0.00' });
    expect(query.groupBy).toHaveBeenCalledWith('j.status');
    expect(query.limit).not.toHaveBeenCalled();
    expect(query.addSelect).toHaveBeenCalledWith(
      'CAST(COALESCE(SUM(j.valor_calculado), 0) AS CHAR)',
      'valor_calculado',
    );
  });
  it('preserva somas superiores à precisão de number', async () => {
    query.getRawMany.mockResolvedValue([
      {
        status: 'PAGO',
        quantidade: '9007199254740993',
        sem_calculo: '0',
        minutos_trabalhados: '9007199254740993',
        valor_calculado: '90071992547409.93',
      },
      {
        status: 'AUTORIZADO',
        quantidade: '1',
        sem_calculo: '0',
        minutos_trabalhados: '1',
        valor_calculado: '0.08',
      },
    ]);
    const res = await get('/relatorios/totais').expect(200);
    expect(res.body.geral).toMatchObject({
      quantidade: '9007199254740994',
      minutos_trabalhados: '9007199254740994',
      valor_calculado: '90071992547410.01',
    });
  });
  it('responde lista vazia e seis status zerados quando não há resultados', async () => {
    const lista = await get('/relatorios/jornadas').expect(200);
    expect(lista.body.itens).toEqual([]);
    expect(lista.body.tem_proxima).toBe(false);
    const totais = await get('/relatorios/totais').expect(200);
    expect(totais.body.por_status).toHaveLength(STATUS_JORNADA.length);
    expect(totais.body.geral).toEqual({
      quantidade: '0',
      sem_calculo: '0',
      minutos_trabalhados: '0',
      horas_trabalhadas: '00:00',
      valor_calculado: '0.00',
    });
  });
  it.each([
    'data_inicio=2026-02-30',
    'data_inicio=2026-09-30&data_fim=2026-09-01',
    'prestador_id=0',
    'prestador_id=1%20OR%201=1',
    'status=OUTRO',
    'status=PAGO&status=REJEITADO',
    'outro=1',
  ])('rejeita filtro inválido %s antes de consultar', async (filtro) => {
    for (const rota of ['jornadas', 'totais'])
      await get(`/relatorios/${rota}?${filtro}`).expect(400);
    expect(banco.getRepository).not.toHaveBeenCalled();
  });
  it.each([
    'pagina=0',
    'pagina=-1',
    'pagina=1.5',
    'pagina=1000001',
    'limite=101',
    'limite=0',
    'limite=2&limite=3',
  ])('rejeita paginação inválida %s', async (filtro) => {
    await get(`/relatorios/jornadas?${filtro}`).expect(400);
    expect(banco.getRepository).not.toHaveBeenCalled();
  });
  it('não aceita paginação nos totais para não sugerir soma restrita à página', async () => {
    await get('/relatorios/totais?pagina=1').expect(400);
    expect(banco.getRepository).not.toHaveBeenCalled();
  });
});
