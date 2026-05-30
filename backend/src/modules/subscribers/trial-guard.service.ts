import { Injectable, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';
import { Subscription } from '../../database/entities/subscription.entity';
import { Budget } from '../../database/entities/budget.entity';
import { UsageTracking } from '../../database/entities/usage-tracking.entity';

/**
 * Trial limits (Janete May 26 ask "limits for the free trial period").
 * Hard-coded for now; if these become a launch-day debate we move them
 * to plan columns. Numbers chosen as: low enough to deter automated
 * abuse, high enough that a real evaluating customer doesn't hit them.
 */
const TRIAL_PDF_LIMIT = 5;
const TRIAL_MESSAGE_LIMIT = 50;
const TRIAL_AI_CALL_LIMIT = 100;

export type TrialState =
  | 'active' // subscription is paid+active OR there's no subscription yet (onboarding)
  | 'trialing' // within trial window, under all limits
  | 'trial_limit_pdf' // trial window OK, PDF count maxed
  | 'trial_limit_message' // trial window OK, message count maxed
  | 'trial_limit_ai' // trial window OK, AI call count maxed
  | 'trial_expired'; // trial_ends_at in the past, no active payment

export interface TrialStatus {
  state: TrialState;
  trial_ends_at: Date | null;
  days_left: number | null;
  pdf_used: number;
  pdf_limit: number;
  message_used: number;
  message_limit: number;
  ai_call_used: number;
  ai_call_limit: number;
}

/**
 * Single source of truth for "is this account allowed to perform a
 * billable action right now?". Every cost-incurring path (PDF gen,
 * inbound WhatsApp orchestration) should consult this so we can't be
 * abused into bleeding AI/WhatsApp/S3 costs by free-trial accounts.
 */
@Injectable()
export class TrialGuardService {
  constructor(
    @InjectRepository(Subscription)
    private readonly subRepo: Repository<Subscription>,
    @InjectRepository(Budget)
    private readonly budgetRepo: Repository<Budget>,
    @InjectRepository(UsageTracking)
    private readonly usageRepo: Repository<UsageTracking>,
  ) {}

  async getStatus(subscriberId: string): Promise<TrialStatus> {
    const subscription = await this.subRepo.findOne({
      where: { subscriber_id: subscriberId },
      order: { created_at: 'DESC' },
    });

    // Sum usage across all months that may have touched the trial
    // window. Trial is 7 days so worst case it spans 2 months.
    const usageRows = await this.usageRepo.find({
      where: { subscriber_id: subscriberId },
      order: { month: 'DESC' },
      take: 2,
    });
    const messages = usageRows.reduce((a, u) => a + (u.messages_count ?? 0), 0);
    const aiCalls = usageRows.reduce((a, u) => a + (u.ai_calls_count ?? 0), 0);

    const base = {
      pdf_used: 0,
      pdf_limit: TRIAL_PDF_LIMIT,
      message_used: messages,
      message_limit: TRIAL_MESSAGE_LIMIT,
      ai_call_used: aiCalls,
      ai_call_limit: TRIAL_AI_CALL_LIMIT,
      trial_ends_at: subscription?.trial_ends_at ?? null,
      days_left: null as number | null,
    };

    // No subscription at all — onboarding state, not gated yet.
    if (!subscription) {
      return { ...base, state: 'active' };
    }

    // Paid + active → no limits apply.
    if (subscription.status === 'active') {
      return { ...base, state: 'active' };
    }

    if (subscription.status === 'trialing') {
      const trialEnd = subscription.trial_ends_at;
      const now = new Date();
      const expired = !trialEnd || trialEnd < now;
      if (expired) {
        return { ...base, state: 'trial_expired' };
      }
      const daysLeft = trialEnd
        ? Math.max(0, Math.ceil((trialEnd.getTime() - now.getTime()) / 86_400_000))
        : null;

      // Count PDFs generated during this trial window. PDF == budget
      // with a non-null pdf_url; budget.created_at >= trial_start.
      const trialStart = trialEnd
        ? new Date(trialEnd.getTime() - 30 * 86_400_000)
        : new Date(0);
      const pdfUsed = await this.budgetRepo.count({
        where: {
          subscriber_id: subscriberId,
          created_at: MoreThan(trialStart),
        },
      });

      const withCounts = { ...base, days_left: daysLeft, pdf_used: pdfUsed };
      if (pdfUsed >= TRIAL_PDF_LIMIT) {
        return { ...withCounts, state: 'trial_limit_pdf' };
      }
      if (messages >= TRIAL_MESSAGE_LIMIT) {
        return { ...withCounts, state: 'trial_limit_message' };
      }
      if (aiCalls >= TRIAL_AI_CALL_LIMIT) {
        return { ...withCounts, state: 'trial_limit_ai' };
      }
      return { ...withCounts, state: 'trialing' };
    }

    // Anything else (cancelled, past_due, failed) — treat as expired
    // for the purpose of cost protection.
    return { ...base, state: 'trial_expired' };
  }

  /** Hard guard for the PDF generation endpoint. */
  async assertPdfAllowed(subscriberId: string): Promise<TrialStatus> {
    const status = await this.getStatus(subscriberId);
    if (status.state === 'trial_expired') {
      throw new ForbiddenException(
        'Seu período de teste de 7 dias acabou. Assine um plano em app.bosszap.com.br pra continuar gerando orçamentos.',
      );
    }
    if (status.state === 'trial_limit_pdf') {
      throw new ForbiddenException(
        `Você atingiu o limite de ${TRIAL_PDF_LIMIT} orçamentos do teste grátis. Assine um plano pra gerar mais.`,
      );
    }
    return status;
  }
}
