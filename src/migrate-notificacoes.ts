import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';
import { SCHEMA_NOTIFICACOES } from './notificacoes/schema.js';

async function executar() {
  // Nunca iniciar envios ao inspecionar/migrar schema.
  process.env.PUSH_NOTIFICATIONS_ENABLED = 'false';
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const banco = app.get(DataSource);
    const tabelas: { TABLE_NAME: string }[] = await banco.query(
      `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('notificacoes','dispositivos_notificacao','entregas_push')`,
    );
    console.log(`Tabelas de notificações encontradas: ${tabelas.length}/3.`);
    if (!process.argv.includes('--apply')) {
      console.log(
        'Inspeção apenas. Use --apply para criar tabelas ausentes sem excluir dados.',
      );
      return;
    }
    for (const sql of SCHEMA_NOTIFICACOES) await banco.query(sql);
    // Detecta estruturas incompatíveis de tentativas anteriores, sem alterá-las silenciosamente.
    await banco.query(
      'SELECT id,usuario_id,jornada_id,tipo,titulo,mensagem,lida_em,criada_em FROM notificacoes LIMIT 0',
    );
    await banco.query(
      'SELECT id,usuario_id,expo_push_token,plataforma,ativo FROM dispositivos_notificacao LIMIT 0',
    );
    await banco.query(
      'SELECT id,notificacao_id,dispositivo_id,estado,tentativas,proxima_em,ticket_id,erro FROM entregas_push LIMIT 0',
    );
    console.log(
      'Schema de notificações preparado. DDL MySQL possui commit implícito; nenhuma jornada foi alterada.',
    );
  } finally {
    await app.close();
  }
}
executar().catch(() => {
  console.error(
    'Falha ao preparar notificações. Confira conexão e compatibilidade do schema.',
  );
  process.exitCode = 1;
});
