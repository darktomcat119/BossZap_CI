import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrchestratorService } from './orchestrator.service';
import { IntentClassifierService } from './intent-classifier.service';
import { OnboardingService } from './onboarding.service';
import { ConversationService } from './conversation.service';
import { ActionExecutorService } from './action-executor.service';
import { GptService } from './gpt.service';
import { ConversationHistory } from '../../database/entities/conversation-history.entity';
import { Subscriber } from '../../database/entities/subscriber.entity';
import { UsageTracking } from '../../database/entities/usage-tracking.entity';
import { SubscribersModule } from '../subscribers/subscribers.module';
import { AgendaModule } from '../agenda/agenda.module';
import { FinancialModule } from '../financial/financial.module';
import { BudgetModule } from '../budget/budget.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { SubscriberCategoriesModule } from '../subscriber-categories/subscriber-categories.module';
import { ProductsModule } from '../products/products.module';
import { ClientsModule } from '../clients/clients.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { WebsocketModule } from '../websocket/websocket.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ConversationHistory, Subscriber, UsageTracking]),
    SubscribersModule,
    SubscriberCategoriesModule,
    forwardRef(() => AgendaModule),
    forwardRef(() => FinancialModule),
    forwardRef(() => BudgetModule),
    forwardRef(() => AnalyticsModule),
    forwardRef(() => ProductsModule),
    forwardRef(() => ClientsModule),
    // For the CLIENT_PHOTO_SET intent — ActionExecutor needs to
    // download incoming WhatsApp images and push them to S3.
    forwardRef(() => WhatsappModule),
    // Broadcast 'client:updated' after applyClientPhoto so any open
    // Clientes page picks up the new avatar without a page refresh.
    WebsocketModule,
  ],
  providers: [
    OrchestratorService,
    IntentClassifierService,
    OnboardingService,
    ConversationService,
    ActionExecutorService,
    GptService,
  ],
  exports: [OrchestratorService, ConversationService, ActionExecutorService],
})
export class AiModule {}
