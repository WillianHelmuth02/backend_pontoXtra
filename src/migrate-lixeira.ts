import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';
import { migrarLixeira } from './jornadas/lixeira.migration.js';

async function migrate() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    console.log(
      await migrarLixeira(
        app.get(DataSource),
        process.argv.includes('--apply'),
      ),
    );
  } finally {
    await app.close();
  }
}
migrate().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Falha ao preparar lixeira.',
  );
  process.exitCode = 1;
});
