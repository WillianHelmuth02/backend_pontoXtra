import { Module } from '@nestjs/common';
import { NotificacoesService } from './notificacoes.service.js';
import { NotificacoesController } from './notificacoes.controller.js';
import { PushService } from './push.service.js';
@Module({
  controllers: [NotificacoesController],
  providers: [NotificacoesService, PushService],
})
export class NotificacoesModule {}
