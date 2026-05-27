import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FinancialRecord } from '../../database/entities/financial-record.entity';
import { FinancialService } from './financial.service';
import { FinancialController } from './financial.controller';
import { WebsocketModule } from '../websocket/websocket.module';

@Module({
  // WebsocketModule provides EventsGateway so the service can emit
  // 'financial:created' after every record save — listeners in
  // dashboard / notifications bell pick it up live.
  imports: [TypeOrmModule.forFeature([FinancialRecord]), WebsocketModule],
  controllers: [FinancialController],
  providers: [FinancialService],
  exports: [FinancialService],
})
export class FinancialModule {}
