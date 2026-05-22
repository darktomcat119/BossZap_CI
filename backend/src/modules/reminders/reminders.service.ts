import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SubscribersService } from '../subscribers/subscribers.service';
import { AgendaService } from '../agenda/agenda.service';
import { BudgetService } from '../budget/budget.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';

type Lang = 'pt-BR' | 'es' | 'en';

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly subscribers: SubscribersService,
    private readonly agenda: AgendaService,
    private readonly budget: BudgetService,
    private readonly whatsapp: WhatsappService,
  ) {}

  /** Master switch — reminders only fire when REMINDERS_ENABLED=true. */
  private get enabled(): boolean {
    return this.config.get<string>('REMINDERS_ENABLED') === 'true';
  }

  private lang(raw: string | null | undefined): Lang {
    return raw === 'es' || raw === 'en' ? raw : 'pt-BR';
  }

  private fmtDateBR(value: string): string {
    const iso = value.length > 10 ? value : `${value}T00:00:00`;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return value;
    return `${String(d.getDate()).padStart(2, '0')}/${String(
      d.getMonth() + 1,
    ).padStart(2, '0')}/${d.getFullYear()}`;
  }

  private fmtBRL(n: number): string {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(Number(n) || 0);
  }

  /**
   * Daily 8 AM (server time): remind each active subscriber of their
   * appointments for *tomorrow*.
   */
  @Cron(CronExpression.EVERY_DAY_AT_8AM, { name: 'event-reminders' })
  async sendEventReminders(): Promise<void> {
    if (!this.enabled) return;

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const day = tomorrow.toISOString().slice(0, 10);

    const subs = await this.subscribers.findAllActive();
    this.logger.log(`Event reminders: scanning ${subs.length} subscribers for ${day}`);

    let sent = 0;
    for (const sub of subs) {
      if (!sub.phone) continue;
      try {
        const events = (
          await this.agenda.findByDateRange(sub.id, day, day)
        ).filter((e) => (e.status ?? 'scheduled') === 'scheduled');
        if (events.length === 0) continue;

        const lang = this.lang(sub.preferred_language);
        const lines = events.map((e) => {
          const time = e.event_time ? e.event_time.slice(0, 5) : null;
          return `• ${time ? `${time} — ` : ''}${e.title}`;
        });

        const header: Record<Lang, string> = {
          'pt-BR': `📅 Lembrete: você tem ${events.length} compromisso${events.length === 1 ? '' : 's'} amanhã (${this.fmtDateBR(day)}):`,
          es: `📅 Recordatorio: tienes ${events.length} cita${events.length === 1 ? '' : 's'} mañana (${this.fmtDateBR(day)}):`,
          en: `📅 Reminder: you have ${events.length} appointment${events.length === 1 ? '' : 's'} tomorrow (${this.fmtDateBR(day)}):`,
        };
        const footer: Record<Lang, string> = {
          'pt-BR': 'Bom trabalho! 💪',
          es: '¡Buen trabajo! 💪',
          en: 'Have a great day! 💪',
        };

        await this.whatsapp.sendText({
          to: sub.phone,
          subscriberId: sub.id,
          text: `${header[lang]}\n\n${lines.join('\n')}\n\n${footer[lang]}`,
          priority: 'P2',
        });
        sent++;
      } catch (err) {
        this.logger.warn(
          `Event reminder failed for ${sub.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    this.logger.log(`Event reminders: sent ${sent}`);
  }

  /**
   * Daily 9 AM (server time): remind each active subscriber of open
   * budgets that expire within the next 2 days, so they can follow up.
   */
  @Cron(CronExpression.EVERY_DAY_AT_9AM, { name: 'budget-expiry-reminders' })
  async sendBudgetExpiryReminders(): Promise<void> {
    if (!this.enabled) return;

    const subs = await this.subscribers.findAllActive();
    this.logger.log(`Budget-expiry reminders: scanning ${subs.length} subscribers`);

    let sent = 0;
    for (const sub of subs) {
      if (!sub.phone) continue;
      try {
        const budgets = await this.budget.findExpiringSoon(sub.id, 2);
        if (budgets.length === 0) continue;

        const lang = this.lang(sub.preferred_language);
        const lines = budgets.map((b) => {
          const who = b.client_name || (lang === 'es' ? 'cliente' : lang === 'en' ? 'client' : 'cliente');
          const num = b.document_number ? `${b.document_number} — ` : '';
          return `• ${num}${who}: ${this.fmtBRL(Number(b.total_amount))} (${lang === 'es' ? 'vence' : lang === 'en' ? 'expires' : 'vence'} ${this.fmtDateBR(b.valid_until as string)})`;
        });

        const header: Record<Lang, string> = {
          'pt-BR': `📋 ${budgets.length} orçamento${budgets.length === 1 ? '' : 's'} vencendo nos próximos dias — talvez valha um follow-up:`,
          es: `📋 ${budgets.length} presupuesto${budgets.length === 1 ? '' : 's'} por vencer en los próximos días — quizás convenga un seguimiento:`,
          en: `📋 ${budgets.length} quote${budgets.length === 1 ? '' : 's'} expiring in the next few days — might be worth a follow-up:`,
        };
        const footer: Record<Lang, string> = {
          'pt-BR': 'Se quiser, posso reenviar algum deles. 😊',
          es: 'Si quieres, puedo reenviar alguno. 😊',
          en: 'I can re-send any of them if you want. 😊',
        };

        await this.whatsapp.sendText({
          to: sub.phone,
          subscriberId: sub.id,
          text: `${header[lang]}\n\n${lines.join('\n')}\n\n${footer[lang]}`,
          priority: 'P2',
        });
        sent++;
      } catch (err) {
        this.logger.warn(
          `Budget-expiry reminder failed for ${sub.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    this.logger.log(`Budget-expiry reminders: sent ${sent}`);
  }
}
