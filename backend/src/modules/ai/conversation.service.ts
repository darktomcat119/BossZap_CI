import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';
import { ConversationHistory } from '../../database/entities/conversation-history.entity';

const MAX_CONTEXT_MESSAGES = 20;
const CONTEXT_TIMEOUT_MS = 30 * 60 * 1000;

interface ContextMessage {
  role: 'user' | 'assistant';
  content: string;
}

@Injectable()
export class ConversationService {
  constructor(
    @InjectRepository(ConversationHistory)
    private readonly historyRepo: Repository<ConversationHistory>,
  ) {}

  async getContext(subscriberId: string): Promise<ContextMessage[]> {
    const cutoff = new Date(Date.now() - CONTEXT_TIMEOUT_MS);

    const messages = await this.historyRepo.find({
      where: {
        subscriber_id: subscriberId,
        created_at: MoreThan(cutoff),
      },
      order: { created_at: 'DESC' },
      take: MAX_CONTEXT_MESSAGES,
    });

    return messages.reverse().map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));
  }

  async saveMessage(
    subscriberId: string,
    role: 'user' | 'assistant',
    content: string,
    intent?: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    await this.historyRepo.save({
      subscriber_id: subscriberId,
      role,
      content,
      intent,
      metadata,
    });
  }

  /**
   * Returns the most recent assistant message for a subscriber, optionally
   * constrained to a time window. Used by the inbound processor to detect
   * follow-up image uploads (e.g. user sent the logo right after the AI
   * asked for it).
   */
  async getLastAssistantMessage(
    subscriberId: string,
    sinceMinutes = 10,
  ): Promise<ConversationHistory | null> {
    const cutoff = new Date(Date.now() - sinceMinutes * 60 * 1000);
    const message = await this.historyRepo.findOne({
      where: {
        subscriber_id: subscriberId,
        role: 'assistant',
        created_at: MoreThan(cutoff),
      },
      order: { created_at: 'DESC' },
    });
    return message ?? null;
  }

  /**
   * Returns the extracted_data of the most recent BUDGET_PREVIEW message
   * within the given time window. Used by the orchestrator to retrieve
   * pending budget details when the user confirms PDF generation.
   */
  async getLastPendingBudget(
    subscriberId: string,
    withinMinutes = 30,
  ): Promise<Record<string, unknown> | null> {
    const cutoff = new Date(Date.now() - withinMinutes * 60 * 1000);
    // Look for the most recent assistant message that carries a
    // pending_budget metadata blob, regardless of intent. This lets
    // a conversation like Preview → "Não, troca o item 2" → "ok" →
    // "Sim, gera" still find the pending budget two turns back.
    // (Audit fix #10, May 2026: previously this query filtered by
    // intent='BUDGET_PREVIEW' so any negation in between wiped the
    // user's context.)
    const candidates = await this.historyRepo.find({
      where: {
        subscriber_id: subscriberId,
        role: 'assistant',
        created_at: MoreThan(cutoff),
      },
      order: { created_at: 'DESC' },
      take: 10,
    });
    for (const message of candidates) {
      const meta = message.metadata as
        | { pending_budget?: Record<string, unknown> }
        | undefined;
      if (meta?.pending_budget) return meta.pending_budget;
    }
    return null;
  }

  /**
   * Look up the most recent `pending_client_photo` metadata persisted
   * by a CLIENT_PHOTO_SET turn. Used by the inbound processor to
   * route the next incoming image to the right client. 10-minute
   * window matches LOGO_UPLOAD_REQUEST so the two flows feel
   * consistent.
   */
  async getLastPendingClientPhoto(
    subscriberId: string,
    withinMinutes = 10,
  ): Promise<{ client_id: string; client_name: string } | null> {
    const cutoff = new Date(Date.now() - withinMinutes * 60 * 1000);
    const message = await this.historyRepo.findOne({
      where: {
        subscriber_id: subscriberId,
        role: 'assistant',
        intent: 'CLIENT_PHOTO_SET',
        created_at: MoreThan(cutoff),
      },
      order: { created_at: 'DESC' },
    });
    if (!message?.metadata) return null;
    const pending = (
      message.metadata as {
        pending_client_photo?: { client_id: string; client_name: string };
      }
    ).pending_client_photo;
    return pending ?? null;
  }
}
