import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';
import { migrarAprovacoes } from './jornadas/aprovacoes.migration.js';

async function executar() {
  process.env.PUSH_NOTIFICATIONS_ENABLED = 'false';
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    console.log(
      await migrarAprovacoes(
        app.get(DataSource),
        process.argv.includes('--apply'),
      ),
    );
  } finally {
    await app.close();
  }
}
executar().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'Falha ao preparar dupla aprovação.',
  );
  process.exitCode = 1;
});
