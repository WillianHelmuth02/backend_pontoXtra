import type { DataSource } from 'typeorm';

export async function migrarLixeira(banco: DataSource, aplicar: boolean) {
  const colunas: {
    COLUMN_NAME: string;
    COLUMN_TYPE: string;
    IS_NULLABLE: string;
  }[] = await banco.query(
    "SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='jornadas' AND COLUMN_NAME IN ('excluida_em','excluida_por','status')",
  );
  const status = colunas.find((c) => c.COLUMN_NAME === 'status');
  if (!status?.COLUMN_TYPE.includes("'CANCELADO'"))
    throw new Error('Aplique a migração de cancelamento antes da lixeira.');
  const novas = colunas.filter((c) => c.COLUMN_NAME !== 'status');
  if (novas.length) {
    if (
      novas.length !== 2 ||
      !novas.some(
        (c) =>
          c.COLUMN_NAME === 'excluida_em' &&
          c.COLUMN_TYPE === 'datetime' &&
          c.IS_NULLABLE === 'YES',
      ) ||
      !novas.some(
        (c) =>
          c.COLUMN_NAME === 'excluida_por' &&
          c.COLUMN_TYPE === 'bigint unsigned' &&
          c.IS_NULLABLE === 'YES',
      )
    )
      throw new Error(
        'Schema parcial ou divergente de lixeira; nenhuma alteração aplicada.',
      );
    const fk: unknown[] = await banco.query(
      "SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='jornadas' AND COLUMN_NAME='excluida_por' AND REFERENCED_TABLE_NAME='usuarios' AND REFERENCED_COLUMN_NAME='id'",
    );
    if (!fk.length)
      throw new Error(
        'Colunas de lixeira sem FK esperada; revisar schema antes de continuar.',
      );
    return 'Migração de lixeira já aplicada; nenhum dado alterado.';
  }
  if (!aplicar)
    return 'Schema compatível. Use --apply para adicionar os campos e o índice de lixeira, preservando registros existentes.';
  // DDL MySQL tem commit implícito. Um único ALTER evita uma migração em etapas.
  await banco.query(
    'ALTER TABLE jornadas ADD COLUMN excluida_em DATETIME NULL, ADD COLUMN excluida_por BIGINT UNSIGNED NULL, ADD CONSTRAINT fk_jornadas_excluida_por FOREIGN KEY (excluida_por) REFERENCES usuarios(id), ADD INDEX idx_jornadas_lixeira (excluida_em, id)',
  );
  return 'Migração de lixeira aplicada: colunas opcionais, FK e índice adicionados. Nenhuma jornada ou histórico foi excluído.';
}
