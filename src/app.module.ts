import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { SetoresModule } from './setores/setores.module.js';
import { FuncoesModule } from './funcoes/funcoes.module.js';
import { PrestadoresModule } from './prestadores/prestadores.module.js';
import { AuthModule } from './auth/auth.module.js';
import { JornadasModule } from './jornadas/jornadas.module.js';
import { RelatoriosModule } from './relatorios/relatorios.module.js';
import { NotificacoesModule } from './notificacoes/notificacoes.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const port = Number(config.get<string>('DB_PORT', '3306'));
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
          throw new Error('DB_PORT deve ser uma porta válida entre 1 e 65535.');
        }

        return {
          type: 'mysql' as const,
          host: config.get<string>('DB_HOST', '127.0.0.1'),
          port,
          username: config.getOrThrow<string>('DB_USERNAME'),
          password: config.getOrThrow<string>('DB_PASSWORD'),
          database: config.get<string>('DB_DATABASE', 'pontoxtra'),
          autoLoadEntities: true,
          synchronize: false,
          migrationsRun: false,
          dropSchema: false,
          retryAttempts: 1,
          connectTimeout: 10000,
          supportBigNumbers: true,
          bigNumberStrings: true,
        };
      },
    }),
    SetoresModule,
    FuncoesModule,
    PrestadoresModule,
    AuthModule,
    JornadasModule,
    RelatoriosModule,
    NotificacoesModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
