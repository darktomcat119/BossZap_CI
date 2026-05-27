import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from '../../database/entities/client.entity';
import { Budget } from '../../database/entities/budget.entity';
import { ClientsService } from './clients.service';
import { ClientsController } from './clients.controller';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { WebsocketModule } from '../websocket/websocket.module';

@Module({
  // WhatsappModule provides MediaService which runs the sharp resize +
  // S3 upload pipeline. WebsocketModule provides EventsGateway so the
  // controller can broadcast 'client:updated' after an avatar upload —
  // any open Clientes page gets the fresh row without an F5.
  imports: [
    TypeOrmModule.forFeature([Client, Budget]),
    WhatsappModule,
    WebsocketModule,
  ],
  controllers: [ClientsController],
  providers: [ClientsService],
  exports: [ClientsService],
})
export class ClientsModule {}
