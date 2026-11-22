import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ConfigService } from '@nestjs/config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Permite somente os endereços configurados do frontend. CORS controla o
  // acesso pelo navegador; as permissões da API continuam dependendo do token.
  const config = app.get(ConfigService);
  const origins = config
    .get<string>('CORS_ORIGINS', 'http://localhost:8081,http://127.0.0.1:8081')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: origins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  // O aparelho precisa alcançar a API pela rede, além do loopback do PC.
  await app.listen(config.get<string>('PORT', '3000'), config.get<string>('HOST', '0.0.0.0'));
}
await bootstrap();
