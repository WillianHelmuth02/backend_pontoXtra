import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';
import request from 'supertest';
import { AuthModule } from './auth.module.js';
import { SenhasService } from './senhas.service.js';
import { SessoesService } from './sessoes.service.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import type { Perfil } from '../usuarios/usuario.entity.js';
import { SetoresController } from '../setores/setores.controller.js';
import { SetoresService } from '../setores/setores.service.js';
import { FuncoesController } from '../funcoes/funcoes.controller.js';
import { FuncoesService } from '../funcoes/funcoes.service.js';
import { PrestadoresController } from '../prestadores/prestadores.controller.js';
import { PrestadoresService } from '../prestadores/prestadores.service.js';

// AuthModule real, guard global real, hashing real; apenas persistência é simulada.
describe('Login, usuários e permissões HTTP', () => {
  let app: INestApplication;
  let sessoes: SessoesService;
  let senhas: SenhasService;
  let hash: string;
  const senha = 'Senha de teste longa 123!';
  const banco = new Map<string, Usuario>();
  const repo = {
    find: vi.fn(),
    findOne: vi.fn(),
    findOneBy: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    update: vi.fn(),
  };
  const cadastro = {
    listar: vi.fn(),
    buscar: vi.fn(),
    criar: vi.fn(),
    atualizar: vi.fn(),
    desativar: vi.fn(),
  };
  const token = (id: string) =>
    sessoes.criar(id, banco.get(id)!.senha_hash, 3600);
  const chamada = () => request(app.getHttpServer());
  const headers = (id: string) => ({ Authorization: `Bearer ${token(id)}` });
  const dados = {
    nome: 'Nova Conta',
    email: 'nova@example.com',
    senha,
    perfil: 'OPERACIONAL',
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AuthModule],
      controllers: [
        SetoresController,
        FuncoesController,
        PrestadoresController,
      ],
      providers: [
        { provide: SetoresService, useValue: cadastro },
        { provide: FuncoesService, useValue: cadastro },
        { provide: PrestadoresService, useValue: cadastro },
      ],
    })
      .overrideProvider(getRepositoryToken(Usuario))
      .useValue(repo)
      .overrideProvider(ConfigService)
      .useValue({ get: () => '3600' })
      .compile();
    app = module.createNestApplication();
    await app.init();
    senhas = module.get(SenhasService);
    sessoes = module.get(SessoesService);
    hash = await senhas.gerar(senha);
  });
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
    for (const id of ['1', '2', '3', '4']) sessoes.revogarUsuario(id);
    banco.clear();
    for (const [indice, perfil] of (
      ['ADMINISTRADOR', 'RH', 'OPERACIONAL'] as Perfil[]
    ).entries()) {
      const id = String(indice + 1);
      banco.set(id, {
        id,
        nome: perfil,
        email: `${perfil.toLowerCase()}@example.com`,
        perfil,
        ativo: true,
        senha_hash: hash,
        criado_em: new Date(),
        atualizado_em: new Date(),
      });
    }
    repo.find.mockImplementation(({ where }: { where: { ativo?: boolean } }) =>
      Promise.resolve(
        [...banco.values()].filter(
          (u) => where.ativo === undefined || u.ativo === where.ativo,
        ),
      ),
    );
    repo.findOneBy.mockImplementation(({ id }: { id: string }) =>
      Promise.resolve(banco.get(id) ?? null),
    );
    repo.findOne.mockImplementation(
      ({ where }: { where: { id?: string; email?: string } }) =>
        Promise.resolve(
          [...banco.values()].find((u) =>
            where.id ? u.id === where.id : u.email === where.email,
          ) ?? null,
        ),
    );
    repo.create.mockImplementation((value: Partial<Usuario>) => value);
    repo.save.mockImplementation((value: Usuario) => {
      const row = Object.assign(new Usuario(), value, {
        id: '4',
        criado_em: new Date(),
        atualizado_em: new Date(),
      });
      banco.set(row.id, row);
      return Promise.resolve(row);
    });
    repo.update.mockImplementation(
      (criterio: string | Partial<Usuario>, value: Partial<Usuario>) => {
        const id = typeof criterio === 'string' ? criterio : criterio.id!;
        const atual = banco.get(id);
        if (
          !atual ||
          (typeof criterio !== 'string' &&
            Object.entries(criterio).some(
              ([chave, esperado]) => atual[chave as keyof Usuario] !== esperado,
            ))
        )
          return Promise.resolve({ affected: 0 });
        banco.set(id, Object.assign(new Usuario(), atual, value));
        return Promise.resolve({ affected: 1 });
      },
    );
    cadastro.listar.mockResolvedValue([]);
    cadastro.buscar.mockResolvedValue({ id: '1' });
    cadastro.criar.mockResolvedValue({ id: '1' });
    cadastro.atualizar.mockResolvedValue({ id: '1' });
    cadastro.desativar.mockResolvedValue({ id: '1', ativo: false });
  });
  afterAll(async () => {
    await app.close();
  });

  it('faz login, retorna token com validade e consulta o próprio usuário sem hash', async () => {
    const res = await chamada()
      .post('/auth/login')
      .send({ email: ' RH@EXAMPLE.COM ', senha })
      .expect(200);
    expect(res.body).toMatchObject({
      token_type: 'Bearer',
      expires_in: 3600,
      usuario: { id: '2', perfil: 'RH' },
    });
    expect(res.body.access_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.usuario).not.toHaveProperty('senha_hash');
    await chamada()
      .get('/auth/me')
      .auth(res.body.access_token, { type: 'bearer' })
      .expect(200);
  });
  it.each(['senha errada', 'inativo', 'inexistente'])(
    'usa erro genérico para %s',
    async (caso) => {
      if (caso === 'inativo') banco.get('3')!.ativo = false;
      const res = await chamada()
        .post('/auth/login')
        .send({
          email:
            caso === 'inexistente'
              ? 'ausente@example.com'
              : 'operacional@example.com',
          senha: caso === 'senha errada' ? 'incorreta' : senha,
        })
        .expect(401);
      expect(res.body.message).toBe('E-mail ou senha inválidos.');
      expect(res.body).not.toHaveProperty('access_token');
    },
  );
  it.each([
    {},
    { email: 'invalido', senha },
    { email: 'rh@example.com', senha: null },
    { email: 'rh@example.com', senha, perfil: 'ADMINISTRADOR' },
  ])('rejeita login inválido %j', async (body) => {
    await chamada().post('/auth/login').send(body).expect(400);
  });

  it('logout revoga apenas a sessão apresentada', async () => {
    const primeiro = token('2');
    const segundo = token('2');
    await chamada()
      .post('/auth/logout')
      .auth(primeiro, { type: 'bearer' })
      .expect(204);
    await chamada()
      .get('/auth/me')
      .auth(primeiro, { type: 'bearer' })
      .expect(401);
    await chamada()
      .get('/auth/me')
      .auth(segundo, { type: 'bearer' })
      .expect(200);
  });
  it('rejeita sessão expirada sem esperar o relógio real', async () => {
    const sessao = token('2');
    const agora = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(agora + 3600001);
    await chamada()
      .get('/auth/me')
      .auth(sessao, { type: 'bearer' })
      .expect(401);
  });
  it('rejeita token alterado, ausente e perfil forjado por header', async () => {
    await chamada().get('/auth/me').expect(401);
    await chamada()
      .get('/auth/me')
      .auth('x'.repeat(43), { type: 'bearer' })
      .expect(401);
    await chamada()
      .post('/usuarios')
      .set(headers('3'))
      .set('perfil', 'ADMINISTRADOR')
      .send(dados)
      .expect(403);
    expect(repo.save).not.toHaveBeenCalled();
  });

  for (const rota of ['setores', 'funcoes', 'prestadores']) {
    const body =
      rota === 'setores'
        ? { nome: 'Teste' }
        : rota === 'funcoes'
          ? { nome: 'Teste', valor_hora: '20.00' }
          : { nome: 'Teste', documento: 'DOC1' };
    it(`${rota}: todas as rotas exigem autenticação`, async () => {
      await chamada().get(`/${rota}`).expect(401);
      await chamada().get(`/${rota}/1`).expect(401);
      await chamada().post(`/${rota}`).send(body).expect(401);
      await chamada().patch(`/${rota}/1`).send({ nome: 'Novo' }).expect(401);
      await chamada().patch(`/${rota}/1/desativar`).expect(401);
      expect(cadastro.criar).not.toHaveBeenCalled();
    });
    it.each(['1', '2', '3'])(
      `${rota}: perfil da conta %s pode consultar; apenas RH mantém`,
      async (id) => {
        const h = headers(id);
        await chamada().get(`/${rota}`).set(h).expect(200);
        await chamada().get(`/${rota}/1`).set(h).expect(200);
        await chamada()
          .post(`/${rota}`)
          .set(h)
          .send(body)
          .expect(id === '2' ? 201 : 403);
        await chamada()
          .patch(`/${rota}/1`)
          .set(h)
          .send({ nome: 'Novo' })
          .expect(id === '2' ? 200 : 403);
        await chamada()
          .patch(`/${rota}/1/desativar`)
          .set(h)
          .expect(id === '2' ? 200 : 403);
        if (id !== '2') expect(cadastro.criar).not.toHaveBeenCalled();
      },
    );
  }

  it('somente administrador gerencia contas e nenhuma consulta expõe senha', async () => {
    await chamada().get('/usuarios').expect(401);
    for (const id of ['2', '3']) {
      const h = headers(id);
      await chamada().get('/usuarios').set(h).expect(403);
      await chamada().get('/usuarios/1').set(h).expect(403);
      await chamada().post('/usuarios').set(h).send(dados).expect(403);
      await chamada()
        .patch('/usuarios/1')
        .set(h)
        .send({ nome: 'Outro' })
        .expect(403);
      await chamada().patch('/usuarios/1/desativar').set(h).expect(403);
    }
    const h = headers('1');
    const res = await chamada().get('/usuarios?ativo=true').set(h).expect(200);
    expect(res.body).toHaveLength(3);
    expect(JSON.stringify(res.body)).not.toContain('senha');
    expect(repo.find).toHaveBeenCalledWith({
      where: { ativo: true },
      order: { nome: 'ASC', id: 'ASC' },
    });
    const unica = await chamada().get('/usuarios/2').set(h).expect(200);
    expect(unica.body).not.toHaveProperty('senha_hash');
  });
  it('administrador cria usuário com hash salgado e sem devolver credencial', async () => {
    const senhaNova = 'lua azul';
    const res = await chamada()
      .post('/usuarios')
      .set(headers('1'))
      .send({ ...dados, senha: senhaNova })
      .expect(201);
    expect(res.body).toMatchObject({
      id: '4',
      ativo: true,
      perfil: 'OPERACIONAL',
    });
    expect(res.body).not.toHaveProperty('senha_hash');
    expect(res.body).not.toHaveProperty('senha');
    const salvo = banco.get('4')!;
    expect(salvo.senha_hash).not.toBe(hash);
    expect(await senhas.conferir(senhaNova, salvo.senha_hash)).toBe(true);
    expect(salvo).not.toHaveProperty('senha');
  });
  it.each([
    { nome: '' },
    { nome: 'x'.repeat(121) },
    { email: 'erro' },
    { senha: 'x'.repeat(7) },
    { senha: ' '.repeat(20) },
    { senha: 'x'.repeat(129) },
    { perfil: 'ROOT' },
    { perfil: null },
    { senha_hash: 'hash' },
    { id: '5' },
    { criado_em: '2026' },
  ])('rejeita campos inválidos na gestão %j', async (campos) => {
    const h = headers('1');
    await chamada()
      .post('/usuarios')
      .set(h)
      .send({ ...dados, ...campos })
      .expect(400);
    await chamada().patch('/usuarios/2').set(h).send(campos).expect(400);
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('rejeita edição vazia, ativo textual, filtro e IDs inválidos', async () => {
    const h = headers('1');
    await chamada().patch('/usuarios/2').set(h).send({}).expect(400);
    await chamada()
      .patch('/usuarios/2')
      .set(h)
      .send({ ativo: 'false' })
      .expect(400);
    await chamada().get('/usuarios?ativo=outro').set(h).expect(400);
    for (const id of ['0', '-1', 'abc', '18446744073709551616'])
      await chamada().get(`/usuarios/${id}`).set(h).expect(400);
    await chamada().get('/usuarios/99').set(h).expect(404);
    await chamada()
      .patch('/usuarios/99')
      .set(h)
      .send({ nome: 'Novo' })
      .expect(404);
  });
  it('trata e-mail duplicado na criação e edição', async () => {
    const erro = new QueryFailedError(
      'SQL',
      [],
      Object.assign(new Error(), { code: 'ER_DUP_ENTRY' }),
    );
    repo.save.mockRejectedValueOnce(erro);
    repo.update.mockRejectedValueOnce(erro);
    const h = headers('1');
    await chamada().post('/usuarios').set(h).send(dados).expect(409);
    await chamada()
      .patch('/usuarios/2')
      .set(h)
      .send({ email: 'administrador@example.com' })
      .expect(409);
  });
  it('altera perfil, revoga sessão antiga e aplica o novo perfil', async () => {
    const antigo = token('2');
    await chamada()
      .patch('/usuarios/2')
      .set(headers('1'))
      .send({ perfil: 'OPERACIONAL' })
      .expect(200);
    await chamada()
      .get('/auth/me')
      .auth(antigo, { type: 'bearer' })
      .expect(401);
    await chamada()
      .post('/setores')
      .set(headers('2'))
      .send({ nome: 'Novo' })
      .expect(403);
  });
  it('desativação seguida de reativação não restaura tokens antigos', async () => {
    const antigo = token('2');
    const h = headers('1');
    await chamada().patch('/usuarios/2/desativar').set(h).expect(200);
    await chamada()
      .patch('/usuarios/2')
      .set(h)
      .send({ ativo: true })
      .expect(200);
    await chamada()
      .get('/auth/me')
      .auth(antigo, { type: 'bearer' })
      .expect(401);
  });
  it('troca a senha e invalida sessões; senha anterior deixa de funcionar', async () => {
    const antigo = token('2');
    const nova = 'mar calmo';
    const res = await chamada()
      .patch('/usuarios/2')
      .set(headers('1'))
      .send({ senha: nova })
      .expect(200);
    expect(res.body).not.toHaveProperty('senha_hash');
    await chamada()
      .get('/auth/me')
      .auth(antigo, { type: 'bearer' })
      .expect(401);
    await chamada()
      .post('/auth/login')
      .send({ email: 'rh@example.com', senha })
      .expect(401);
    await chamada()
      .post('/auth/login')
      .send({ email: 'rh@example.com', senha: nova })
      .expect(200);
  });
  it.each(['1', '2', '3'])(
    'permite editar o próprio nome com a conta %s',
    async (id) => {
      const atual = headers(id);
      const res = await chamada()
        .patch('/auth/me')
        .set(atual)
        .send({ nome: '  Nome atualizado  ' })
        .expect(200);
      expect(res.body).toMatchObject({
        id,
        nome: 'Nome atualizado',
        perfil: banco.get(id)!.perfil,
      });
      expect(res.body).not.toHaveProperty('senha_hash');
      await chamada().get('/auth/me').set(atual).expect(200);
    },
  );

  it('bloqueia alterações da própria conta sem sessão, perfil forjado e troca sem senha atual', async () => {
    await chamada().patch('/auth/me').send({ nome: 'Nome' }).expect(401);
    const atual = headers('2');
    for (const dados of [
      { perfil: 'ADMINISTRADOR' },
      { id: '1' },
      { ativo: false },
      { senha: 'senha nova' },
    ]) {
      await chamada().patch('/auth/me').set(atual).send(dados).expect(400);
    }
    await chamada()
      .patch('/auth/me')
      .set(atual)
      .send({ email: 'novo@example.com', senhaAtual: 'incorreta' })
      .expect(403);
    expect(repo.update).not.toHaveBeenCalled();
    await chamada().get('/auth/me').set(atual).expect(200);
  });

  it('permite trocar e-mail e senha da própria conta e revoga todas as sessões', async () => {
    const atual = headers('3');
    const outro = headers('3');
    const novoEmail = 'novo@example.com';
    const novaSenha = 'mar azul';
    await chamada()
      .patch('/auth/me')
      .set(atual)
      .send({ email: novoEmail, senha: novaSenha, senhaAtual: senha })
      .expect(200);
    await chamada().get('/auth/me').set(atual).expect(401);
    await chamada().get('/auth/me').set(outro).expect(401);
    await chamada()
      .post('/auth/login')
      .send({ email: novoEmail, senha })
      .expect(401);
    await chamada()
      .post('/auth/login')
      .send({ email: novoEmail, senha: novaSenha })
      .expect(200);
  });

  it('relê usuário ativo e perfil a cada chamada', async () => {
    const t = token('2');
    banco.get('2')!.perfil = 'OPERACIONAL';
    await chamada()
      .post('/setores')
      .auth(t, { type: 'bearer' })
      .send({ nome: 'Novo' })
      .expect(403);
    banco.get('2')!.ativo = false;
    await chamada().get('/auth/me').auth(t, { type: 'bearer' }).expect(401);
  });
  it('impede remover o próprio acesso administrativo', async () => {
    const h = headers('1');
    await chamada().patch('/usuarios/1/desativar').set(h).expect(409);
    await chamada()
      .patch('/usuarios/1')
      .set(h)
      .send({ perfil: 'RH' })
      .expect(409);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('limita tentativas por conta sem depender de IP informado em header', async () => {
    const conferir = vi.spyOn(senhas, 'conferir').mockResolvedValue(false);
    for (let i = 0; i < 10; i++) {
      await chamada()
        .post('/auth/login')
        .set('X-Forwarded-For', `10.0.0.${i}`)
        .send({ email: 'limite@example.com', senha })
        .expect(401);
    }
    await chamada()
      .post('/auth/login')
      .send({ email: 'limite@example.com', senha })
      .expect(429);
    expect(conferir).toHaveBeenCalledTimes(10);
  });
});
