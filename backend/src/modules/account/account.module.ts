import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Subscriber } from '../../database/entities/subscriber.entity';
import { Plan } from '../../database/entities/plan.entity';
import { AccountUser } from '../../database/entities/account-user.entity';
import { AccountPhone } from '../../database/entities/account-phone.entity';
import { AccountService } from './account.service';
import { AccountController } from './account.controller';
import { WhatsappModule } from '../whatsapp/whatsapp.module';

@Module({
  // WhatsappModule provides WhatsappService for fire-and-forget invite
  // messages sent to a newly added phone before they confirm.
  imports: [
    TypeOrmModule.forFeature([Subscriber, Plan, AccountUser, AccountPhone]),
    WhatsappModule,
  ],
  controllers: [AccountController],
  providers: [AccountService],
  exports: [AccountService],
})
export class AccountModule {}
