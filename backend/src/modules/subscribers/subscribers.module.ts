import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Subscriber } from '../../database/entities/subscriber.entity';
import { AccountPhone } from '../../database/entities/account-phone.entity';
import { Subscription } from '../../database/entities/subscription.entity';
import { Budget } from '../../database/entities/budget.entity';
import { UsageTracking } from '../../database/entities/usage-tracking.entity';
import { SubscribersService } from './subscribers.service';
import { SubscribersController } from './subscribers.controller';
import { TrialGuardService } from './trial-guard.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Subscriber,
      AccountPhone,
      Subscription,
      Budget,
      UsageTracking,
    ]),
  ],
  controllers: [SubscribersController],
  providers: [SubscribersService, TrialGuardService],
  exports: [SubscribersService, TrialGuardService],
})
export class SubscribersModule {}
