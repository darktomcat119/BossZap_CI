import { Module, forwardRef } from '@nestjs/common';
import { SubscribersModule } from '../subscribers/subscribers.module';
import { AgendaModule } from '../agenda/agenda.module';
import { BudgetModule } from '../budget/budget.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { RemindersService } from './reminders.service';

@Module({
  imports: [
    SubscribersModule,
    forwardRef(() => AgendaModule),
    forwardRef(() => BudgetModule),
    forwardRef(() => WhatsappModule),
  ],
  providers: [RemindersService],
})
export class RemindersModule {}
