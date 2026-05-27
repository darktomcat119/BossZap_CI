import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Event } from '../../database/entities/event.entity';
import { AgendaService } from './agenda.service';
import { AgendaController } from './agenda.controller';
import { WebsocketModule } from '../websocket/websocket.module';

@Module({
  // WebsocketModule provides EventsGateway so AgendaService can emit
  // 'event:created' after a new appointment is saved.
  imports: [TypeOrmModule.forFeature([Event]), WebsocketModule],
  controllers: [AgendaController],
  providers: [AgendaService],
  exports: [AgendaService],
})
export class AgendaModule {}
