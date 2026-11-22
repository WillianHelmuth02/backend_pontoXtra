/** Somente leitura: node --env-file=.env scripts/inspect-schema.cjs. Sem dados pessoais. */
const mysql = require('mysql2/promise');
async function run() {
  const conexao = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE || 'pontoxtra', connectTimeout: 5000,
  });
  try {
    const [colunas] = await conexao.execute('SELECT TABLE_NAME AS tabela, COLUMN_NAME AS coluna, COLUMN_TYPE AS tipo, IS_NULLABLE AS aceita_null FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION');
    const [vinculos] = await conexao.execute('SELECT TABLE_NAME AS tabela, COLUMN_NAME AS coluna, REFERENCED_TABLE_NAME AS referencia, REFERENCED_COLUMN_NAME AS chave FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME, COLUMN_NAME');
    if (process.argv.includes('--markdown')) {
      const linhas = ['# Dicionário de dados inspecionado — 28/10/2026', '',
        'Gerado por consulta somente leitura de information_schema no MySQL local. Tipos e FKs refletem o schema observado nesta revisão; não contém linhas de negócio ou credenciais. Significados e regras estão na [especificação atual](../Documentos/ESPECIFICACAO_ATUAL.md). Não é um dump nem uma migração.', '',
        `Tabelas observadas: **${new Set(colunas.map((c) => c.tabela)).size}**. Seis centrais, três de notificações e duas de controle. BOOLEAN é representado como tinyint(1) pelo MySQL. IDs são BIGINT UNSIGNED; valores monetários são DECIMAL; horários DATETIME não carregam fuso no tipo.`, ''];
      for (const tabela of new Set(colunas.map((c) => c.tabela))) {
        linhas.push(`## ${tabela}`, '', '| Campo | Tipo físico | Aceita NULL | Referência |', '| --- | --- | --- | --- |');
        for (const c of colunas.filter((c) => c.tabela === tabela)) {
          const fk = vinculos.find((v) => v.tabela === tabela && v.coluna === c.coluna);
          linhas.push(`| ${c.coluna} | ${c.tipo} | ${c.aceita_null === 'YES' ? 'Sim' : 'Não'} | ${fk ? `${fk.referencia}.${fk.chave}` : '—'} |`);
        }
        linhas.push('');
      }
      linhas.push('## Limites da inspeção', '', 'A consulta verifica estrutura e FKs; não reconcilia dados, não executa DDL, não mede carga e não comprova backup/restauração ou concorrência. Chaves UNIQUE/CHECK e regras de exclusão devem ser consultadas também no SQL/migrações e nos serviços. A tabela controle_migracoes_aprovacao é criada pelo script de aprovação, além das dez tabelas do SQL inicial.');
      console.log(linhas.join('\n'));
    } else console.log(JSON.stringify({ colunas, vinculos }, null, 2));
  } finally { await conexao.end(); }
}
run().catch((error) => { console.error('Inspeção não concluída:', error.code || 'SEM_CODIGO'); process.exitCode = 1; });
