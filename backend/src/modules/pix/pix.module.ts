import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BudgetPayment } from '../../database/entities/budget-payment.entity';
import { Budget } from '../../database/entities/budget.entity';
import { PixService } from './pix.service';
import { PixController } from './pix.controller';
import { PIX_GATEWAY } from './pix-gateway.interface';
import { MockPixGateway } from './mock-pix.gateway';

@Module({
  imports: [TypeOrmModule.forFeature([BudgetPayment, Budget])],
  controllers: [PixController],
  providers: [
    PixService,
    // Swap this binding for a real PSP adapter (Asaas/Mercado Pago/…)
    // once credentials exist — nothing else changes.
    { provide: PIX_GATEWAY, useClass: MockPixGateway },
  ],
  exports: [PixService],
})
export class PixModule {}
