import type { DataSource } from 'typeorm';

export async function migrarHorariosPrevistos(banco: DataSource, aplicar: boolean) {
  const colunas: { COLUMN_NAME: string; COLUMN_TYPE: string; IS_NULLABLE: string }[] = await banco.query(
    "SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='jornadas' AND COLUMN_NAME IN ('chegada_prevista','saida_prevista')",
  );
  if (colunas.length) {
    if (colunas.length !== 2 || colunas.some((c) => c.COLUMN_TYPE !== 'time' || c.IS_NULLABLE !== 'YES'))
      throw new Error('Schema parcial ou divergente de horários previstos.');
    return 'Migração de horários previstos já aplicada; nenhum dado alterado.';
  }
  if (!aplicar) return 'Schema compatível. Use --apply para adicionar os horários previstos.';
  await banco.query('ALTER TABLE jornadas ADD COLUMN chegada_prevista TIME NULL, ADD COLUMN saida_prevista TIME NULL');
  return 'Horários previstos adicionados; jornadas existentes permanecem sem previsão preenchida.';
}
