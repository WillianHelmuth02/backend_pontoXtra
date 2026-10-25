import { DataSource } from 'typeorm';
import { migrarAprovacoes } from './aprovacoes.migration.js';
import { STATUS_JORNADA } from './jornada.entity.js';

describe('Migração de aprovações: preservação e reexecução', () => {
  const schema = (novo = false) => [
    {
      COLUMN_NAME: 'status',
      COLUMN_TYPE: `enum(${STATUS_JORNADA.slice(0, novo ? 10 : 7)
        .map((s) => `'${s}'`)
        .join(',')})`,
      IS_NULLABLE: 'NO',
      COLUMN_DEFAULT: novo
        ? 'AGUARDANDO_AUTORIZACAO_REALIZACAO'
        : 'EM_ANDAMENTO',
    },
    {
      COLUMN_NAME: 'excluida_em',
      COLUMN_TYPE: 'datetime',
      IS_NULLABLE: 'YES',
      COLUMN_DEFAULT: null,
    },
    ...(novo
      ? [
          'realizacao_decidida_por',
          'realizacao_decidida_em',
          'justificativa_rejeicao_realizacao',
          'legado_sem_aprovacao_previa',
        ].map((name, index) => ({
          COLUMN_NAME: name,
          COLUMN_TYPE: [
            'bigint unsigned',
            'datetime',
            'varchar(1000)',
            'tinyint(1)',
          ][index],
          IS_NULLABLE: index === 3 ? 'NO' : 'YES',
          COLUMN_DEFAULT: index === 3 ? '0' : null,
        }))
      : []),
  ];
  function banco(campos: object[], aplicado = false) {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('information_schema')) return campos;
      if (sql.includes('COUNT(*)')) return [{ total: '3' }];
      if (sql.startsWith('SELECT chave'))
        return aplicado ? [{ chave: '20261024_dupla_aprovacao' }] : [];
      return {};
    });
    return {
      query,
      transaction: async (fn: (m: { query: typeof query }) => Promise<void>) =>
        fn({ query }),
    };
  }
  it('inspeção não altera schema nem jornadas', async () => {
    const db = banco(schema());
    await migrarAprovacoes(db as unknown as DataSource, false);
    expect(db.query).toHaveBeenCalledTimes(1);
  });
  it('acrescenta estados/campos e mapeia legado sem autorizar retroativamente', async () => {
    const db = banco(schema());
    await migrarAprovacoes(db as unknown as DataSource, true);
    const comandos = db.query.mock.calls.map(([sql]) => sql);
    expect(
      comandos.some(
        (sql) =>
          sql.startsWith('ALTER TABLE jornadas') &&
          sql.includes('ADD COLUMN realizacao_decidida_por') &&
          sql.includes("DEFAULT 'AGUARDANDO_AUTORIZACAO_REALIZACAO'"),
      ),
    ).toBe(true);
    expect(
      comandos.some(
        (sql) =>
          sql.startsWith(
            'UPDATE jornadas SET legado_sem_aprovacao_previa=TRUE',
          ) && sql.includes('realizacao_decidida_por IS NULL'),
      ),
    ).toBe(true);
    expect(
      comandos.some(
        (sql) =>
          sql.startsWith(
            "UPDATE jornadas SET status='AGUARDANDO_AUTORIZACAO_REALIZACAO'",
          ) && sql.includes('entrada_em IS NULL'),
      ),
    ).toBe(true);
    expect(comandos.some((sql) => /DROP |DELETE |TRUNCATE /.test(sql))).toBe(
      false,
    );
    expect(
      comandos
        .filter((sql) => sql.startsWith('UPDATE'))
        .some((sql) => sql.includes('realizacao_decidida_por=')),
    ).toBe(false);
  });
  it('marcador impede novo mapeamento ou alteração de jornadas', async () => {
    const db = banco(schema(true), true);
    await migrarAprovacoes(db as unknown as DataSource, true);
    expect(
      db.query.mock.calls.some(
        ([sql]) => sql.startsWith('UPDATE') || sql.startsWith('ALTER'),
      ),
    ).toBe(false);
  });
  it('schema parcial é recusado antes de qualquer escrita', async () => {
    const db = banco([...schema(), { COLUMN_NAME: 'realizacao_decidida_em' }]);
    await expect(
      migrarAprovacoes(db as unknown as DataSource, true),
    ).rejects.toThrow('Schema');
    expect(db.query).toHaveBeenCalledTimes(1);
  });
  it('enum desconhecido é recusado', async () => {
    const campos = schema();
    campos[0].COLUMN_TYPE = "enum('OUTRO')";
    const db = banco(campos);
    await expect(
      migrarAprovacoes(db as unknown as DataSource, true),
    ).rejects.toThrow('Schema');
    expect(db.query).toHaveBeenCalledTimes(1);
  });
  it('colunas existentes com tipos divergentes não são aceitas silenciosamente', async () => {
    const campos = schema(true);
    campos.find(
      (c) => c.COLUMN_NAME === 'realizacao_decidida_em',
    )!.COLUMN_TYPE = 'varchar(100)';
    const db = banco(campos);
    await expect(
      migrarAprovacoes(db as unknown as DataSource, true),
    ).rejects.toThrow('Schema');
    expect(db.query).toHaveBeenCalledTimes(1);
  });
});
