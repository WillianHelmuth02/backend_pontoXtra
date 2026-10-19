import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { AppModule } from './app.module.js';
import { JornadasService } from './jornadas/jornadas.service.js';
import { Usuario } from './usuarios/usuario.entity.js';
import { Prestador } from './prestadores/prestador.entity.js';
import { Funcao } from './funcoes/funcao.entity.js';
import { Setor } from './setores/setor.entity.js';
import { Jornada } from './jornadas/jornada.entity.js';
import { HistoricoJornada } from './jornadas/historico-jornada.entity.js';

/** Integração opt-in no MySQL configurado, sem commit de fixtures.
 * Todas as chamadas do service usam o mesmo EntityManager transacional real.
 * Não mede concorrência entre conexões e não substitui os testes HTTP dos guards.
 * Rollback não reverte contadores AUTO_INCREMENT: lacunas de IDs são normais.
 */
async function checkFlow() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  const banco = app.get(DataSource);
  const runner = banco.createQueryRunner();
  const createdIds: {
    entity:
      | typeof Jornada
      | typeof HistoricoJornada
      | typeof Usuario
      | typeof Prestador
      | typeof Funcao
      | typeof Setor;
    id: string;
  }[] = [];
  try {
    await runner.connect();
    await runner.startTransaction();
    const manager = runner.manager;
    const tag = randomUUID().slice(0, 12);
    const save = async <T extends Usuario | Prestador | Funcao | Setor>(
      entity: T,
    ): Promise<T> => {
      const value = await manager.save(entity);
      createdIds.push({
        entity: entity.constructor as typeof Usuario,
        id: String(value.id),
      });
      return value;
    };
    const usuarios = await Promise.all(
      (['OPERACIONAL', 'RH', 'ADMINISTRADOR'] as const).map((perfil) =>
        save(
          Object.assign(new Usuario(), {
            nome: `Validação ${perfil}`,
            email: `${perfil.toLowerCase()}-${tag}@teste.invalid`,
            senha_hash: 'fixture-transacional-sem-login',
            perfil,
            ativo: true,
          }),
        ),
      ),
    );
    const [operacional, rh, administrador] = usuarios.map((usuario) =>
      String(usuario.id),
    );
    const prestador = await save(
      Object.assign(new Prestador(), {
        nome: `Validação ${tag}`,
        documento: `TESTE-${tag}`,
        ativo: true,
      }),
    );
    const funcao = await save(
      Object.assign(new Funcao(), {
        nome: `Validação ${tag}`,
        valor_hora: '25.50',
        ativo: true,
      }),
    );
    const setor = await save(
      Object.assign(new Setor(), { nome: `Validação ${tag}`, ativo: true }),
    );
    // Só troca o limite da transação: repositories e SQL continuam sendo reais.
    const transacional = {
      transaction: <T>(callback: (m: EntityManager) => Promise<T>) =>
        callback(manager),
      getRepository: manager.getRepository.bind(manager),
    } as unknown as DataSource;
    const service = new JornadasService(transacional);
    const dto = {
      prestador_id: String(prestador.id),
      funcao_id: String(funcao.id),
      setor_id: String(setor.id),
      data_jornada: '2026-10-18',
    };
    let jornada = await service.criar(dto, operacional);
    createdIds.push({ entity: Jornada, id: jornada.id });
    await assert.rejects(service.criar(dto, operacional));
    jornada = await service.registrarEvento(jornada.id, 'ENTRADA', operacional);
    await assert.rejects(
      service.executarFluxo(
        jornada.id,
        { acao: 'CANCELAMENTO', justificativa: 'Não permitido após entrada' },
        rh,
      ),
    );
    const nextSecond = () =>
      new Promise((resolve) => setTimeout(resolve, 1100));
    await nextSecond();
    await service.registrarEvento(jornada.id, 'INICIO_INTERVALO', operacional);
    await nextSecond();
    await service.registrarEvento(jornada.id, 'FIM_INTERVALO', operacional);
    await nextSecond();
    jornada = await service.registrarEvento(jornada.id, 'SAIDA', operacional);
    assert.equal(jornada.status, 'AGUARDANDO_CONFERENCIA');
    await service.executarFluxo(jornada.id, { acao: 'CONFERENCIA' }, rh);
    await service.executarFluxo(
      jornada.id,
      { acao: 'REJEICAO', justificativa: 'Validar correção' },
      administrador,
    );
    jornada = await service.executarFluxo(
      jornada.id,
      {
        acao: 'CORRECAO',
        dados: {
          entrada_em: new Date('2026-10-18T11:00:00Z'),
          inicio_intervalo_em: new Date('2026-10-18T15:00:00Z'),
          fim_intervalo_em: new Date('2026-10-18T16:00:00Z'),
          saida_em: new Date('2026-10-18T20:00:00Z'),
        },
      },
      rh,
    );
    assert.equal(jornada.minutos_trabalhados, 480);
    assert.equal(jornada.valor_calculado, '204.00');
    await service.executarFluxo(jornada.id, { acao: 'CONFERENCIA' }, rh);
    await service.executarFluxo(
      jornada.id,
      { acao: 'AUTORIZACAO' },
      administrador,
    );
    jornada = await service.executarFluxo(
      jornada.id,
      { acao: 'PAGAMENTO', data_pagamento: '2026-10-18' },
      rh,
    );
    assert.equal(jornada.status, 'PAGO');
    const aberta = await service.criar(dto, rh);
    createdIds.push({ entity: Jornada, id: aberta.id });
    await service.executarFluxo(
      aberta.id,
      {
        acao: 'CANCELAMENTO',
        justificativa: 'Validação de cancelamento auditável',
      },
      rh,
    );
    const historico = await service.historico(aberta.id);
    assert.equal(
      historico.at(-1)?.dados_novos?.justificativa_cancelamento,
      'Validação de cancelamento auditável',
    );
    const nova = await service.criar(dto, operacional);
    createdIds.push({ entity: Jornada, id: nova.id });
    assert.equal(
      nova.status,
      'EM_ANDAMENTO',
      'Cancelamento libera nova jornada para o prestador',
    );
    for (const item of createdIds.filter((item) => item.entity === Jornada)) {
      const eventos = await service.historico(item.id);
      for (const evento of eventos)
        createdIds.push({ entity: HistoricoJornada, id: evento.id });
    }
    console.log(
      'MySQL real: criação, conflito, entrada/intervalo/saída, correção, conferência, rejeição, autorização, pagamento e cancelamento validados.',
    );
  } finally {
    try {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
      for (const item of createdIds) {
        const found = await banco
          .getRepository(item.entity)
          .findOneBy({ id: item.id });
        assert.equal(found, null, 'Fixture permaneceu após rollback');
      }
      console.log(
        'Rollback confirmado: nenhum registro temporário de validação permaneceu no banco.',
      );
    } finally {
      await app.close();
    }
  }
}
checkFlow().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'Falha na validação do fluxo MySQL.',
  );
  process.exitCode = 1;
});
