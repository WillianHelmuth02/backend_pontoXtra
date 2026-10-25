import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';

/** Migração explícita e idempotente: adiciona CANCELADO ao fim do ENUM, sem
 * renumerar os status antigos, apagar linhas ou executar o SQL de recriação.
 * Sem --apply apenas inspeciona. DDL MySQL possui commit implícito; por isso
 * validamos a definição exata antes de alterar e não prometemos rollback DDL.
 */
async function migrate() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const banco = app.get(DataSource);
    const rows: {
      COLUMN_TYPE: string;
      IS_NULLABLE: string;
      COLUMN_DEFAULT: string;
    }[] = await banco.query(
      "SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jornadas' AND COLUMN_NAME = 'status'",
    );
    const anterior =
      "enum('EM_ANDAMENTO','AGUARDANDO_CONFERENCIA','AGUARDANDO_AUTORIZACAO','AUTORIZADO','REJEITADO','PAGO')";
    const novo = anterior.slice(0, -1) + ",'CANCELADO')";
    const coluna = rows[0];
    if (
      coluna?.COLUMN_TYPE ===
        novo.slice(0, -1) +
          ",'AGUARDANDO_AUTORIZACAO_REALIZACAO','AUTORIZADA_PARA_REALIZACAO','REALIZACAO_REJEITADA')" &&
      coluna.COLUMN_DEFAULT === 'AGUARDANDO_AUTORIZACAO_REALIZACAO'
    ) {
      console.log('Schema de dupla aprovação já inclui CANCELADO.');
      return;
    }
    if (
      !coluna ||
      coluna.IS_NULLABLE !== 'NO' ||
      coluna.COLUMN_DEFAULT !== 'EM_ANDAMENTO'
    )
      throw new Error(
        'Definição inesperada da coluna; migração não executada.',
      );
    if (coluna.COLUMN_TYPE === novo) {
      console.log('Migração já aplicada: CANCELADO disponível.');
      return;
    }
    if (coluna.COLUMN_TYPE !== anterior)
      throw new Error('ENUM divergente; migração não executada.');
    if (!process.argv.includes('--apply')) {
      console.log(
        'Inspeção concluída: coluna compatível. Use --apply para adicionar CANCELADO.',
      );
      return;
    }
    const antes: { total: string }[] = await banco.query(
      'SELECT CAST(COUNT(*) AS CHAR) AS total FROM jornadas',
    );
    await banco.query(
      `ALTER TABLE jornadas MODIFY COLUMN status ${novo} NOT NULL DEFAULT 'EM_ANDAMENTO'`,
    );
    const depois: { total: string }[] = await banco.query(
      'SELECT CAST(COUNT(*) AS CHAR) AS total FROM jornadas',
    );
    console.log(
      `CANCELADO adicionado. Jornadas antes: ${antes[0]?.total}; depois: ${depois[0]?.total}. Nenhum registro removido.`,
    );
  } finally {
    await app.close();
  }
}
migrate().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Falha ao migrar cancelamento.',
  );
  process.exitCode = 1;
});
