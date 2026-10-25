import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';
import { Usuario } from './usuarios/usuario.entity.js';
import { Prestador } from './prestadores/prestador.entity.js';
import { Funcao } from './funcoes/funcao.entity.js';
import { Setor } from './setores/setor.entity.js';
import { Jornada } from './jornadas/jornada.entity.js';
import { NotificacoesService } from './notificacoes/notificacoes.service.js';
import { avisarJornada } from './notificacoes/avisos.js';

async function verificar() {
  process.env.PUSH_NOTIFICATIONS_ENABLED = 'false';
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  const banco = app.get(DataSource);
  const runner = banco.createQueryRunner();
  let usuarioId = '';
  let jornadaId = '';
  try {
    await runner.connect();
    await runner.startTransaction();
    const m = runner.manager;
    const tag = randomUUID();
    const user = await m.save(
      Object.assign(new Usuario(), {
        nome: 'Teste notificações',
        email: `${tag}@teste.invalid`,
        senha_hash: 'fixture-sem-login',
        perfil: 'OPERACIONAL',
        ativo: true,
      }),
    );
    usuarioId = String(user.id);
    const prestador = await m.save(
      Object.assign(new Prestador(), {
        nome: 'Teste notificações',
        documento: tag.slice(0, 20),
        ativo: true,
      }),
    );
    const funcao = await m.save(
      Object.assign(new Funcao(), {
        nome: tag,
        valor_hora: '20.00',
        ativo: true,
      }),
    );
    const setor = await m.save(
      Object.assign(new Setor(), { nome: tag, ativo: true }),
    );
    const j = await m.save(
      Object.assign(new Jornada(), {
        prestador_id: prestador.id,
        funcao_id: funcao.id,
        setor_id: setor.id,
        criada_por: user.id,
        data_jornada: '2026-10-23',
        valor_hora: '20.00',
        status: 'CANCELADO',
      }),
    );
    jornadaId = String(j.id);
    const service = new NotificacoesService({
      query: m.query.bind(m),
      transaction: async (fn: (manager: typeof m) => Promise<void>) => fn(m),
    } as unknown as DataSource);
    const dto = { token: `ExpoPushToken[teste_${tag}]`, plataforma: 'android' };
    await service.registrar(usuarioId, dto);
    // Exercita helper real com seletor limitado às fixtures deste teste.
    await avisarJornada(
      {
        find: async () => [user],
        query: m.query.bind(m),
      } as unknown as typeof m,
      j,
      'AUTORIZACAO',
      '0',
    );
    const lista = await service.listar(usuarioId, {});
    assert.equal(lista.itens.length, 1);
    assert.equal(lista.nao_lidas, 1);
    const id = String(lista.itens[0].id);
    const filas: unknown[] = await m.query(
      'SELECT id FROM entregas_push WHERE notificacao_id=?',
      [id],
    );
    assert.equal(filas.length, 1);
    await service.ler(usuarioId, id);
    await service.ler(usuarioId, id);
    assert.equal((await service.listar(usuarioId, {})).nao_lidas, 0);
    await assert.rejects(service.ler('0', id));
    await m.update(Jornada, j.id, { excluida_em: new Date() });
    assert.equal((await service.listar(usuarioId, {})).itens.length, 0);
    await m.delete(Jornada, j.id);
    assert.equal(
      (
        (await m.query('SELECT id FROM notificacoes WHERE id=?', [
          id,
        ])) as unknown[]
      ).length,
      0,
    );
    assert.equal(
      (
        (await m.query('SELECT id FROM entregas_push WHERE notificacao_id=?', [
          id,
        ])) as unknown[]
      ).length,
      0,
    );
    await service.remover(usuarioId, dto);
    console.log(
      'MySQL: registro de dispositivo, aviso/fila, propriedade, leitura idempotente, lixeira e cascata de purga validados. Nenhum push enviado.',
    );
  } finally {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
    try {
      if (usuarioId)
        assert.equal(
          (
            (await banco.query('SELECT id FROM usuarios WHERE id=?', [
              usuarioId,
            ])) as unknown[]
          ).length,
          0,
        );
      if (jornadaId)
        assert.equal(
          (
            (await banco.query('SELECT id FROM jornadas WHERE id=?', [
              jornadaId,
            ])) as unknown[]
          ).length,
          0,
        );
    } finally {
      await app.close();
    }
  }
  console.log(
    'Rollback confirmado: fixtures removidas; contadores AUTO_INCREMENT podem avançar.',
  );
}
verificar().catch(() => {
  console.error('Falha na validação MySQL de notificações.');
  process.exitCode = 1;
});
