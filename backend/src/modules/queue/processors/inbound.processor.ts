import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { QUEUE_NAMES } from '../constants';
import { OrchestratorService } from '../../ai/orchestrator.service';
import { ActionExecutorService } from '../../ai/action-executor.service';
import { ConversationService } from '../../ai/conversation.service';
import { WhatsappService } from '../../whatsapp/whatsapp.service';
import { MediaService } from '../../whatsapp/media.service';
import { WindowTrackerService } from '../../whatsapp/window-tracker.service';
import { SubscribersService } from '../../subscribers/subscribers.service';
import { WebhookMessage } from '../../whatsapp/dto/webhook.types';

@Processor(QUEUE_NAMES.WHATSAPP_INBOUND, {
  concurrency: 5,
})
export class InboundProcessor extends WorkerHost {
  private readonly logger = new Logger(InboundProcessor.name);

  constructor(
    private readonly orchestrator: OrchestratorService,
    private readonly actionExecutor: ActionExecutorService,
    private readonly conversation: ConversationService,
    private readonly whatsapp: WhatsappService,
    private readonly media: MediaService,
    private readonly windowTracker: WindowTrackerService,
    private readonly subscribers: SubscribersService,
  ) {
    super();
  }

  async process(job: Job<WebhookMessage>): Promise<void> {
    const message = job.data;
    this.logger.log(`Processing ${message.type} from ${message.from}`);

    try {
      const subscriberId = await this.resolveSubscriberId(message.from);

      // Authorization gate (Mega Print May 21, 2026). Subscribers in
      // suspended / cancelled / inactive get a polite one-liner and
      // the orchestrator is skipped entirely — no LLM tokens spent,
      // no DB writes, no media downloads. They can still talk to a
      // human via the link, just not the bot's automated features.
      const gate = await this.subscribers.findById(subscriberId);
      if (gate && BOT_BLOCKED_STATUSES.has(gate.status)) {
        const message_by_status: Record<string, string> = {
          suspended:
            '⏸️ Sua conta BossZap está pausada no momento. Pra reativar e voltar a usar o bot, acesse app.bosszap.com.br ou fale com nosso suporte. 🙏',
          cancelled:
            '❌ Sua assinatura BossZap foi cancelada. Pra começar de novo, acesse app.bosszap.com.br/register. 😊',
          inactive:
            '💤 Sua conta BossZap está inativa. Acesse app.bosszap.com.br pra reativar. 🙏',
        };
        const reply =
          message_by_status[gate.status] ?? message_by_status.suspended;
        await this.whatsapp.sendText({
          to: message.from,
          text: reply,
          subscriberId,
          priority: 'P2',
        });
        this.logger.log(
          `Blocked message from ${message.from} (status=${gate.status})`,
        );
        return;
      }

      await this.windowTracker.updateWindow(subscriberId);

      let textContent = message.text || '';

      if (message.type === 'audio' && message.mediaId) {
        textContent = await this.media.transcribeAudio(message.mediaId);
      }

      if (message.type === 'image' && message.mediaId) {
        const subscriber = await this.subscribers.findById(subscriberId);

        // Two-turn client photo flow (Mega Print May 2026): if the
        // previous assistant message asked the user to send a client
        // photo, route this image straight to applyClientPhoto. Check
        // this BEFORE the logo path so "manda foto da Maria → [photo]"
        // doesn't get misread as a logo upload.
        const pendingClientPhoto =
          await this.conversation.getLastPendingClientPhoto(subscriberId);

        if (pendingClientPhoto) {
          try {
            const updated = await this.actionExecutor.applyClientPhoto(
              subscriberId,
              pendingClientPhoto.client_id,
              message.mediaId,
            );
            // Send the styled confirmation directly here (skip the
            // orchestrator turn — same shortcut the logo flow uses
            // when status === 'onboarding').
            await this.whatsapp.sendText({
              to: message.from,
              text: `✅ Pronto! Foto da *${updated.name}* atualizada. 📸`,
              subscriberId,
              priority: 'P2',
            });
            this.logger.log(
              `Applied pending client photo: subscriber=${subscriberId} client=${updated.id}`,
            );
            return;
          } catch (err) {
            this.logger.warn(
              `Pending client photo apply failed for ${subscriberId}: ${
                err instanceof Error ? err.message : String(err)
              }`,
            );
            // Fall through to the regular image-handling path so we
            // still react to the message somehow.
          }
        }

        const expectingLogo =
          subscriber.status === 'onboarding' ||
          (await this.recentlyInvitedLogoUpload(subscriberId));

        if (expectingLogo) {
          try {
            const logoUrl = await this.media.processAndStoreImage(
              message.mediaId,
              subscriberId,
              'logo',
            );
            await this.subscribers.update(subscriberId, {
              logo_url: logoUrl,
            });
            textContent = '[Logo received and stored successfully]';
          } catch (err) {
            this.logger.warn(
              `Logo upload failed for ${subscriberId}: ${
                err instanceof Error ? err.message : String(err)
              }`,
            );
            textContent = '[Image received but could not be stored]';
          }
        } else if (!textContent) {
          textContent = '[Image received]';
        }
      }

      if (!textContent && message.type === 'location') {
        const loc = message.location;
        textContent =
          `[Location: ${loc?.latitude}, ` +
          `${loc?.longitude}` +
          (loc?.name ? ` - ${loc.name}` : '') +
          ']';
      }

      const response = await this.orchestrator.processMessage({
        subscriberId,
        phone: message.from,
        text: textContent,
        messageType: message.type,
        mediaId: message.mediaId,
        contactName: message.contactName,
      });

      if (response.documentUrl) {
        await this.whatsapp.sendDocument({
          to: message.from,
          documentUrl: response.documentUrl,
          filename: response.documentFilename || 'document.pdf',
          caption: response.responseText,
          subscriberId,
        });
      } else if (response.mediaUrl) {
        await this.whatsapp.sendImage({
          to: message.from,
          imageUrl: response.mediaUrl,
          caption: response.responseText,
          subscriberId,
        });
      } else if (response.responseText) {
        await this.whatsapp.sendText({
          to: message.from,
          text: response.responseText,
          subscriberId,
          priority: 'P2',
        });
      }

      const pending =
        await this.windowTracker.drainPendingNotifications(subscriberId);
      const sentIds: string[] = [];

      for (const notification of pending) {
        const payload = notification.payload as Record<string, string>;
        if (payload.text) {
          await this.whatsapp.sendText({
            to: message.from,
            text: payload.text,
            subscriberId,
            priority: notification.priority as 'P1' | 'P2' | 'P3',
          });
        }
        sentIds.push(notification.id);
      }

      await this.windowTracker.markNotificationsSent(sentIds);

      this.logger.log(
        `Processed message from ${message.from}, ` +
          `intent: ${response.intent}`,
      );
    } catch (error) {
      this.logger.error(
        `Error processing message from ${message.from}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  /**
   * True if the AI assistant invited a logo upload in the last 10 minutes.
   * That signal lets us auto-treat the next inbound image as a logo,
   * without needing a new DB column or pending-state table.
   */
  private async recentlyInvitedLogoUpload(
    subscriberId: string,
  ): Promise<boolean> {
    const last = await this.conversation.getLastAssistantMessage(
      subscriberId,
      10,
    );
    return last?.intent === 'LOGO_UPLOAD_REQUEST';
  }

  private async resolveSubscriberId(phone: string): Promise<string> {
    const subscriber = await this.subscribers.findByPhone(phone);
    if (subscriber) return subscriber.id;

    const newSubscriber = await this.subscribers.create({
      phone,
      status: 'onboarding',
    });
    return newSubscriber.id;
  }
}

/**
 * Statuses that block all bot interaction. Anyone in these states
 * gets a one-line "your account is X" reply and the orchestrator is
 * skipped entirely — no DB writes, no LLM calls, no media downloads.
 * Janete's May 21 ask: "create the safeguards to prevent unauthorized
 * accesses" — admin suspends a subscriber, bot must stop responding
 * to features (but can still tell them why).
 */
export const BOT_BLOCKED_STATUSES = new Set([
  'suspended',
  'cancelled',
  'inactive',
]);
