import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';

async function checkDatabase() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    abortOnError: false,
    logger: false,
  });
  try {
    const database = app.get(DataSource);
    await database.query('SELECT 1 AS ok');
    console.log('Conexão com o MySQL confirmada: SELECT 1 executado com sucesso.');
  } finally {
    await app.close();
  }
}

try {
  await checkDatabase();
} catch (error: unknown) {
  const code =
    error !== null && typeof error === 'object' && 'code' in error
      ? String(error.code)
      : 'SEM_CODIGO';
  console.error(`Código do erro: ${code}`);
  console.error(
    'Falha na conexão. Confira DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD e DB_DATABASE no .env e se o MySQL está iniciado.',
  );
  process.exitCode = 1;
}
