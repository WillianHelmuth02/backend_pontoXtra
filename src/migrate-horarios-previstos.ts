import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';
import { migrarHorariosPrevistos } from './jornadas/horarios-previstos.migration.js';

const app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
try { console.log(await migrarHorariosPrevistos(app.get(DataSource), process.argv.includes('--apply'))); }
finally { await app.close(); }
