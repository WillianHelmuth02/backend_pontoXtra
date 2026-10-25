import type { DataSource } from 'typeorm';
import { STATUS_JORNADA } from './jornada.entity.js';

/** Executar com a API parada. DDL MySQL tem commit implícito. */
export async function migrarAprovacoes(banco: DataSource, aplicar: boolean) {
  const campos: {
    COLUMN_NAME: string;
    COLUMN_TYPE: string;
    COLUMN_DEFAULT: string | null;
    IS_NULLABLE: string;
  }[] = await banco.query(
    `SELECT COLUMN_NAME,COLUMN_TYPE,COLUMN_DEFAULT,IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='jornadas'`,
  );
  const status = campos.find((c) => c.COLUMN_NAME === 'status');
  const enumNovo = `enum(${STATUS_JORNADA.map((s) => `'${s}'`).join(',')})`;
  const enumAntigo = `enum(${STATUS_JORNADA.slice(0, 7)
    .map((s) => `'${s}'`)
    .join(',')})`;
  const nomes = [
    'realizacao_decidida_por',
    'realizacao_decidida_em',
    'justificativa_rejeicao_realizacao',
    'legado_sem_aprovacao_previa',
  ];
  const encontrados = campos.filter((c) =>
    nomes.includes(c.COLUMN_NAME),
  ).length;
  const tipos: Record<string, string> = {
    realizacao_decidida_por: 'bigint unsigned',
    realizacao_decidida_em: 'datetime',
    justificativa_rejeicao_realizacao: 'varchar(1000)',
    legado_sem_aprovacao_previa: 'tinyint(1)',
  };
  const camposDivergentes =
    encontrados === 4 &&
    campos.some(
      (c) =>
        nomes.includes(c.COLUMN_NAME) &&
        (c.COLUMN_TYPE !== tipos[c.COLUMN_NAME] ||
          c.IS_NULLABLE !==
            (c.COLUMN_NAME === 'legado_sem_aprovacao_previa' ? 'NO' : 'YES')),
    );
  if (
    !status ||
    status.IS_NULLABLE !== 'NO' ||
    ![enumAntigo, enumNovo].includes(status.COLUMN_TYPE) ||
    !['EM_ANDAMENTO', 'AGUARDANDO_AUTORIZACAO_REALIZACAO'].includes(
      status.COLUMN_DEFAULT ?? '',
    ) ||
    ![0, 4].includes(encontrados) ||
    camposDivergentes ||
    !campos.some((c) => c.COLUMN_NAME === 'excluida_em')
  )
    throw new Error(
      'Schema de jornadas divergente ou parcial; nenhuma alteração executada.',
    );
  if (!aplicar)
    return `Inspeção: ENUM ${status.COLUMN_TYPE === enumNovo ? 'novo' : 'antigo'}, campos ${encontrados}/4. Use --apply com a API parada para preparar a dupla aprovação, preservando jornadas.`;
  const antes: { total: string }[] = await banco.query(
    'SELECT CAST(COUNT(*) AS CHAR) AS total FROM jornadas',
  );
  const novasColunas =
    encontrados === 0
      ? `, ADD COLUMN realizacao_decidida_por BIGINT UNSIGNED NULL, ADD COLUMN realizacao_decidida_em DATETIME NULL, ADD COLUMN justificativa_rejeicao_realizacao VARCHAR(1000) NULL, ADD COLUMN legado_sem_aprovacao_previa BOOLEAN NOT NULL DEFAULT FALSE, ADD CONSTRAINT fk_jornadas_realizacao_por FOREIGN KEY (realizacao_decidida_por) REFERENCES usuarios(id)`
      : '';
  if (
    status.COLUMN_TYPE !== enumNovo ||
    status.COLUMN_DEFAULT !== 'AGUARDANDO_AUTORIZACAO_REALIZACAO' ||
    novasColunas
  )
    await banco.query(
      `ALTER TABLE jornadas MODIFY COLUMN status ${enumNovo} NOT NULL DEFAULT 'AGUARDANDO_AUTORIZACAO_REALIZACAO'${novasColunas}`,
    );
  await banco.query(
    `CREATE TABLE IF NOT EXISTS controle_migracoes_aprovacao (chave VARCHAR(100) PRIMARY KEY, aplicada_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB`,
  );
  await banco.transaction(async (manager) => {
    const marcador: unknown[] = await manager.query(
      `SELECT chave FROM controle_migracoes_aprovacao WHERE chave='20261024_dupla_aprovacao' FOR UPDATE`,
    );
    if (marcador.length) return;
    // Sem decisão fictícia: linhas já iniciadas preservam estado, valores e autoria.
    await manager.query(
      `UPDATE jornadas SET legado_sem_aprovacao_previa=TRUE WHERE realizacao_decidida_por IS NULL AND realizacao_decidida_em IS NULL AND (entrada_em IS NOT NULL OR status IN ('AGUARDANDO_CONFERENCIA','AGUARDANDO_AUTORIZACAO','AUTORIZADO','REJEITADO','PAGO'))`,
    );
    await manager.query(
      `UPDATE jornadas SET status='AGUARDANDO_AUTORIZACAO_REALIZACAO',legado_sem_aprovacao_previa=FALSE WHERE status='EM_ANDAMENTO' AND entrada_em IS NULL AND inicio_intervalo_em IS NULL AND fim_intervalo_em IS NULL AND saida_em IS NULL AND realizacao_decidida_por IS NULL AND realizacao_decidida_em IS NULL`,
    );
    await manager.query(
      `INSERT INTO controle_migracoes_aprovacao (chave) VALUES ('20261024_dupla_aprovacao')`,
    );
  });
  const depois: { total: string }[] = await banco.query(
    'SELECT CAST(COUNT(*) AS CHAR) AS total FROM jornadas',
  );
  if (antes[0].total !== depois[0].total)
    throw new Error(
      'Contagem de jornadas mudou durante a migração; interrompa as escritas e confira o ambiente.',
    );
  return `Dupla aprovação preparada. Jornadas antes/depois: ${antes[0].total}/${depois[0].total}. Nenhuma linha removida ou autorização retroativa criada. Reexecução preserva o marcador de migração.`;
}
