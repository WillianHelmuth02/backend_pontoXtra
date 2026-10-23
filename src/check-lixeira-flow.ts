import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { AppModule } from './app.module.js';
import { Jornada } from './jornadas/jornada.entity.js';
import { HistoricoJornada } from './jornadas/historico-jornada.entity.js';
import { JornadasService } from './jornadas/jornadas.service.js';
import { LixeiraService } from './jornadas/lixeira.service.js';
import { RelatoriosService } from './relatorios/relatorios.service.js';
import { Usuario } from './usuarios/usuario.entity.js';
import { Prestador } from './prestadores/prestador.entity.js';
import { Funcao } from './funcoes/funcao.entity.js';
import { Setor } from './setores/setor.entity.js';

/** Integração opt-in: só modifica fixtures próprias dentro de transação com rollback.
 * AUTO_INCREMENT pode avançar; nenhuma jornada existente é excluída neste teste.
 */
async function check() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  const banco = app.get(DataSource);
  const runner = banco.createQueryRunner();
  const fixtures: {
    entity:
      | typeof Usuario
      | typeof Prestador
      | typeof Funcao
      | typeof Setor
      | typeof Jornada;
    id: string;
  }[] = [];
  try {
    await runner.connect();
    await runner.startTransaction();
    const manager = runner.manager;
    const tag = randomUUID().slice(0, 12);
    const salvar = async <
      T extends Usuario | Prestador | Funcao | Setor | Jornada,
    >(
      entity: T,
    ): Promise<T> => {
      const result = await manager.save(entity);
      fixtures.push({
        entity: entity.constructor as typeof Usuario,
        id: String(result.id),
      });
      return result;
    };
    const autor = await salvar(
      Object.assign(new Usuario(), {
        nome: 'Validação lixeira',
        email: `lixeira-${tag}@teste.invalid`,
        senha_hash: 'fixture-sem-login',
        perfil: 'OPERACIONAL',
        ativo: true,
      }),
    );
    const outro = await salvar(
      Object.assign(new Usuario(), {
        nome: 'Outro teste',
        email: `outro-${tag}@teste.invalid`,
        senha_hash: 'fixture-sem-login',
        perfil: 'OPERACIONAL',
        ativo: true,
      }),
    );
    const prestador = await salvar(
      Object.assign(new Prestador(), {
        nome: 'Validação lixeira',
        documento: `LX-${tag}`,
        ativo: true,
      }),
    );
    const funcao = await salvar(
      Object.assign(new Funcao(), {
        nome: `LX-${tag}`,
        valor_hora: '25.50',
        ativo: true,
      }),
    );
    const setor = await salvar(
      Object.assign(new Setor(), { nome: `LX-${tag}`, ativo: true }),
    );
    const nova = async (status: 'CANCELADO' | 'EM_ANDAMENTO' = 'CANCELADO') => {
      const j = await salvar(
        Object.assign(new Jornada(), {
          prestador_id: prestador.id,
          funcao_id: funcao.id,
          setor_id: setor.id,
          criada_por: autor.id,
          data_jornada: '2026-10-22',
          valor_hora: '25.50',
          status,
        }),
      );
      await manager.save(
        Object.assign(new HistoricoJornada(), {
          jornada_id: j.id,
          usuario_id: autor.id,
          acao: 'CRIACAO',
          dados_novos: { status },
        }),
      );
      return j;
    };
    const transacional = (m = manager) =>
      ({
        transaction: async <T>(
          fn: (entityManager: EntityManager) => Promise<T>,
        ): Promise<T> => {
          // Cada operação usa um savepoint real dentro da transação de fixtures.
          await runner.startTransaction();
          try {
            const value = await fn(m);
            await runner.commitTransaction();
            return value;
          } catch (error) {
            await runner.rollbackTransaction();
            throw error;
          }
        },
        getRepository: m.getRepository.bind(m),
      }) as unknown as DataSource;
    const lixeira = new LixeiraService(transacional());
    const jornadas = new JornadasService(transacional());
    const relatorios = new RelatoriosService(transacional());
    const usuario = { id: autor.id, perfil: 'OPERACIONAL' as const };
    const j = await nova();
    assert.equal(
      (await relatorios.totais({ prestador_id: prestador.id })).geral
        .quantidade,
      '1',
    );
    await lixeira.operar({ ids: [j.id] }, 'EXCLUSAO', autor.id);
    assert.equal(
      (await relatorios.totais({ prestador_id: prestador.id })).geral
        .quantidade,
      '0',
    );
    assert.equal(
      (
        await relatorios.jornadas({
          prestador_id: prestador.id,
          pagina: 1,
          limite: 50,
        })
      ).itens.length,
      0,
    );
    assert(!(await jornadas.listar({})).some((item) => item.id === j.id));
    await assert.rejects(jornadas.buscar(j.id));
    assert((await lixeira.listar(usuario)).some((item) => item.id === j.id));
    assert((await lixeira.detalhes(j.id, usuario)).historico.length >= 2);
    await assert.rejects(
      lixeira.detalhes(j.id, { id: outro.id, perfil: 'OPERACIONAL' }),
    );
    await assert.rejects(
      lixeira.operar({ ids: [j.id] }, 'EXCLUSAO_DEFINITIVA', outro.id),
    );
    await lixeira.operar({ ids: [j.id] }, 'RESTAURACAO', autor.id);
    assert.equal((await jornadas.buscar(j.id)).status, 'CANCELADO');
    await lixeira.operar({ ids: [j.id] }, 'EXCLUSAO', autor.id);
    await lixeira.operar({ ids: [j.id] }, 'EXCLUSAO_DEFINITIVA', autor.id);
    assert.equal(await manager.countBy(Jornada, { id: j.id }), 0);
    assert.equal(
      await manager.countBy(HistoricoJornada, { jornada_id: j.id }),
      0,
    );
    assert.equal(await manager.countBy(Prestador, { id: prestador.id }), 1);

    const cancelada = await nova();
    const aberta = await nova('EM_ANDAMENTO');
    await assert.rejects(
      lixeira.operar({ ids: [cancelada.id, aberta.id] }, 'EXCLUSAO', autor.id),
    );
    assert.equal((await jornadas.buscar(cancelada.id)).excluida_em, null);
    await lixeira.operar({ ids: [cancelada.id] }, 'EXCLUSAO', autor.id);
    const antes = await manager.countBy(HistoricoJornada, {
      jornada_id: cancelada.id,
    });
    const falho = {
      findOne: manager.findOne.bind(manager),
      getRepository: manager.getRepository.bind(manager),
      query: manager.query.bind(manager),
      delete: async (
        entity: typeof Jornada | typeof HistoricoJornada,
        criteria: object,
      ) => {
        if (entity === Jornada)
          throw new Error('Falha simulada após remover filhos');
        return manager.delete(entity, criteria);
      },
    } as unknown as EntityManager;
    await assert.rejects(
      new LixeiraService(transacional(falho)).operar(
        { ids: [cancelada.id] },
        'EXCLUSAO_DEFINITIVA',
        autor.id,
      ),
    );
    assert.equal(
      await manager.countBy(HistoricoJornada, { jornada_id: cancelada.id }),
      antes,
      'Rollback real deve restaurar o histórico removido antes da falha',
    );
    assert.equal(await manager.countBy(Jornada, { id: cancelada.id }), 1);
    console.log(
      'MySQL: envio, consulta, autoria, restauração CANCELADO, purga física de jornada/histórico, lote misto e rollback real verificados com fixtures transacionais.',
    );
  } finally {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
    try {
      for (const fixture of fixtures) {
        assert.equal(
          await banco.getRepository(fixture.entity).countBy({ id: fixture.id }),
          0,
          'Fixture não deve permanecer no banco',
        );
        if (fixture.entity === Jornada)
          assert.equal(
            await banco
              .getRepository(HistoricoJornada)
              .countBy({ jornada_id: fixture.id }),
            0,
          );
      }
      console.log(
        'Rollback confirmado: nenhum registro temporário permaneceu no banco.',
      );
    } finally {
      await app.close();
    }
  }
}
check().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Falha na integração da lixeira.',
  );
  process.exitCode = 1;
});
