import { Injectable, Logger } from '@nestjs/common';
import { AgendaService } from '../agenda/agenda.service';
import { FinancialService } from '../financial/financial.service';
import { BudgetService } from '../budget/budget.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { ProductsService } from '../products/products.service';
import { ClientsService } from '../clients/clients.service';
import { SubscribersService } from '../subscribers/subscribers.service';
import { MediaService } from '../whatsapp/media.service';
import { EventsGateway } from '../websocket/events.gateway';
import { signS3GetUrl } from '../../common/s3.util';
import { extractReferencePerson } from '../../common/extract-person';
import {
  resolveDate,
  todayInZone,
  defaultTimezoneForLanguage,
} from '../../common/date-resolver';
import {
  UserInputError,
  BusinessRuleError,
  SystemError,
  categorize,
} from '../../common/ai-errors';

interface ActionContext {
  language: string;
  timezone: string;
  /**
   * When the inbound message was a WhatsApp media (image), the
   * mediaId is threaded through here so action handlers like
   * setClientPhoto can download the bytes and push them to S3.
   * Undefined for text-only messages.
   */
  mediaId?: string;
}

interface ActionResult {
  success: boolean;
  data?: unknown;
  error?: string;
  errorCode?: string;
  errorType?: 'user' | 'business' | 'system';
}

@Injectable()
export class ActionExecutorService {
  private readonly logger = new Logger(ActionExecutorService.name);

  constructor(
    private readonly agenda: AgendaService,
    private readonly financial: FinancialService,
    private readonly budget: BudgetService,
    private readonly analytics: AnalyticsService,
    private readonly products: ProductsService,
    private readonly clients: ClientsService,
    private readonly subscribers: SubscribersService,
    private readonly media: MediaService,
    private readonly events: EventsGateway,
  ) {}

  async execute(
    subscriberId: string,
    intent: string,
    data: Record<string, unknown>,
    language: string,
    timezone?: string,
    extras?: { mediaId?: string },
  ): Promise<ActionResult> {
    const ctx: ActionContext = {
      language,
      timezone: timezone || defaultTimezoneForLanguage(language),
      mediaId: extras?.mediaId,
    };
    try {
      switch (intent) {
        case 'SCHEDULE_CREATE':
          return await this.createEvent(subscriberId, data, ctx);
        case 'SCHEDULE_CANCEL':
          return await this.cancelEvent(subscriberId, data, ctx);
        case 'SCHEDULE_UPDATE':
          return await this.updateEvent(subscriberId, data, ctx);
        case 'SCHEDULE_QUERY':
          return await this.querySchedule(subscriberId, data, ctx);
        case 'FINANCE_INCOME':
          return await this.registerIncome(subscriberId, data, ctx);
        case 'FINANCE_EXPENSE':
          return await this.registerExpense(subscriberId, data, ctx);
        case 'FINANCE_QUERY':
          return await this.queryFinances(subscriberId, data, ctx);
        case 'REPORT_QUERY':
          return await this.queryReport(subscriberId, data, ctx);
        case 'BUDGET_CREATE':
          return await this.createBudget(subscriberId, data, ctx);
        case 'BUDGET_QUERY':
          return await this.queryBudgets(subscriberId, data, ctx);
        case 'PRODUCT_QUERY':
          return await this.queryProduct(subscriberId, data);
        case 'CLIENT_QUERY':
          return await this.queryClient(subscriberId, data);
        case 'CLIENT_PHOTO_SET':
          return await this.setClientPhoto(subscriberId, data, ctx);
        case 'PROFILE_QUERY':
          return await this.queryProfile(subscriberId, data);
        case 'PROFILE_UPDATE':
          return await this.updateProfile(subscriberId, data);
        case 'LANGUAGE_CHANGE':
          return await this.changeLanguage(subscriberId, data);
        default:
          return { success: true };
      }
    } catch (error) {
      const cat = categorize(error);
      const msg = error instanceof Error ? error.message : String(error);
      // System errors get the full stack; user/business errors are
      // expected and only worth one info line.
      if (cat.type === 'system') {
        this.logger.error(
          `Action ${intent} failed [${cat.code}]: ${msg}`,
          error instanceof Error ? error.stack : undefined,
        );
      } else {
        this.logger.warn(`Action ${intent} ${cat.type} error [${cat.code}]: ${msg}`);
      }
      return {
        success: false,
        error: msg,
        errorCode: cat.code,
        errorType: cat.type,
      };
    }
  }

  /**
   * Normalize a loose time string ("7 pm", "7:30pm", "19h", "19:00")
   * to strict HH:MM that Postgres + the create-event DTO accept.
   * Returns undefined if the input is empty or unparseable.
   */
  private parseTime(raw: unknown): string | undefined {
    if (!raw) return undefined;
    const s = String(raw).trim().toLowerCase();
    if (!s) return undefined;

    // Already HH:MM or HH:MM:SS
    const hhmm = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (hhmm) {
      const h = Math.min(23, parseInt(hhmm[1], 10));
      const m = Math.min(59, parseInt(hhmm[2], 10));
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }

    // "7", "7 pm", "7:30 pm", "7h30", "19h"
    const m = s.match(/^(\d{1,2})(?:[:h](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/);
    if (!m) return undefined;
    let h = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    const meridiem = m[3]?.replace(/\./g, '');
    if (meridiem === 'pm' && h < 12) h += 12;
    if (meridiem === 'am' && h === 12) h = 0;
    if (h > 23 || min > 59) return undefined;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  /**
   * Resolve a free-form date in the subscriber's timezone. Returns ISO
   * (YYYY-MM-DD) on success. Returns undefined when the input was empty
   * (caller decides whether that's OK — e.g. defaults to today). Throws
   * UserInputError when the input was non-empty but unparseable, so the
   * orchestrator can show a helpful "I didn't understand the date" reply
   * instead of crashing the action.
   */
  private requireDate(raw: unknown, ctx: ActionContext): string {
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      throw new UserInputError(
        'INVALID_DATE',
        'Date is required for this action',
      );
    }
    const iso = resolveDate(raw, {
      timezone: ctx.timezone,
      language: ctx.language,
    });
    if (!iso) {
      throw new UserInputError(
        'INVALID_DATE',
        `Could not resolve date from input: "${String(raw)}"`,
      );
    }
    return iso;
  }

  private resolveOptionalDate(
    raw: unknown,
    ctx: ActionContext,
  ): string | undefined {
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return undefined;
    }
    const iso = resolveDate(raw, {
      timezone: ctx.timezone,
      language: ctx.language,
    });
    if (!iso) {
      throw new UserInputError(
        'INVALID_DATE',
        `Could not resolve date from input: "${String(raw)}"`,
      );
    }
    return iso;
  }

  private requireAmount(raw: unknown): number {
    const n = Number(raw);
    if (!isFinite(n) || n <= 0) {
      throw new UserInputError(
        'INVALID_AMOUNT',
        `Could not parse amount: "${String(raw)}"`,
      );
    }
    return n;
  }

  private async createEvent(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    // Multi-event path (Mega Print May-2026 audit fix #9). When the
    // user says "agenda comprar flores, ir na Unimed e terapias do
    // Pedro" GPT extracts events=[{...}, {...}, {...}]. Loop and
    // create each individually so nothing is silently lost. Single
    // events still go through the fast path below.
    const events = Array.isArray(data.events)
      ? (data.events as Array<Record<string, unknown>>)
      : null;
    if (events && events.length > 1) {
      const created = [];
      const skipped = [];
      for (const ev of events) {
        try {
          const sub = await this.createEvent(subscriberId, ev, ctx);
          if ((sub.data as Record<string, unknown>)?.id) {
            created.push(sub.data);
          } else {
            skipped.push(ev.title ?? '—');
          }
        } catch (err) {
          skipped.push(
            `${ev.title ?? '—'} (${err instanceof Error ? err.message : 'erro'})`,
          );
        }
      }
      this.logger.log(
        `Multi-create: ${created.length} events created, ${skipped.length} skipped`,
      );
      return {
        success: true,
        data: { events: created, count: created.length, skipped, bulk: true },
      };
    }

    const title = (data.title as string) || 'New event';
    const eventDate = this.requireDate(data.date, ctx);
    const eventTime = this.pickTime(data);

    // Dedupe guard. Janete's audit (Mega Print, May 2026) had 3
    // identical "Consulta médica" rows in her events table — every
    // "obrigada"/"ok" follow-up after a successful SCHEDULE_CREATE
    // re-fired the intent. Block second-create if there's already an
    // event with the same (title, date, time) for this subscriber
    // created in the last 5 minutes.
    try {
      const dup = await this.agenda.existsRecentDuplicate(subscriberId, {
        title,
        event_date: eventDate,
        event_time: eventTime,
        within_seconds: 300,
      });
      if (dup) {
        this.logger.warn(
          `Skipping duplicate event create: "${title}" on ${eventDate}` +
            (eventTime ? ` ${eventTime}` : ''),
        );
        // Return the existing event so the orchestrator can still send
        // a friendly confirmation instead of treating this as a no-op.
        return { success: true, data: dup };
      }
    } catch {
      // Never block on dedupe-check failure — proceed with insert.
    }

    const event = await this.agenda.createEvent(subscriberId, {
      title,
      event_date: eventDate,
      // GPT picks slightly different field names across turns
      // ("time", "event_time", "start_time", "hour"). Accept any.
      event_time: eventTime,
      location: data.location as string | undefined,
      description: data.description as string | undefined,
    });
    return { success: true, data: event };
  }

  private pickTime(data: Record<string, unknown>): string | undefined {
    const candidates = ['time', 'event_time', 'start_time', 'hour'];
    for (const key of candidates) {
      const v = data[key];
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        const parsed = this.parseTime(v);
        if (parsed) return parsed;
      }
    }
    // Last-resort fallback: GPT sometimes packs the hour into the date
    // field (e.g. "2026-04-27T14:00:00Z" or "2026-04-27 14:00"). The
    // date resolver strips the time portion when normalising; here we
    // recover it for the event_time column.
    const rawDate = data.date as string | undefined;
    if (rawDate) {
      const m = String(rawDate).match(/[T ](\d{1,2}):(\d{2})/);
      if (m) {
        const h = Math.min(23, parseInt(m[1], 10));
        const min = Math.min(59, parseInt(m[2], 10));
        return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      }
    }
    return undefined;
  }

  private async cancelEvent(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    // Bulk mode (Mega Print May-2026 audit fix #5). Two routes:
    //   (a) cancel_all=true OR titles=[] omitted with date hint =>
    //       cancel every scheduled event on that date.
    //   (b) titles=[...] provided => cancel each match individually.
    const dateHint = this.resolveOptionalDate(data.date, ctx);
    const cancelAll = data.cancel_all === true || data.all === true;
    const titles = Array.isArray(data.titles)
      ? (data.titles as unknown[])
          .map((t) => String(t).trim())
          .filter(Boolean)
      : undefined;

    if (cancelAll && dateHint) {
      // "exclua todos os compromissos de amanhã"
      const scoped = (await this.agenda.findUpcoming(subscriberId, 100))
        .filter((e) => e.event_date === dateHint && e.status === 'scheduled');
      if (scoped.length === 0) {
        return { success: true, data: { cancelled: [], count: 0 } };
      }
      const cancelled = await Promise.all(
        scoped.map((e) => this.agenda.cancelEvent(subscriberId, e.id)),
      );
      this.logger.log(
        `Bulk-cancelled ${cancelled.length} events on ${dateHint}`,
      );
      return {
        success: true,
        data: { cancelled, count: cancelled.length, bulk: true },
      };
    }

    if (titles && titles.length > 1) {
      // "exclua comprar flores E ir na Unimed E consulta com o Dr X"
      const upcoming = await this.agenda.findUpcoming(subscriberId, 100);
      const scoped = dateHint
        ? upcoming.filter((e) => e.event_date === dateHint)
        : upcoming;
      const cancelled = [];
      const missed = [];
      for (const t of titles) {
        const tl = t.toLowerCase();
        const match = scoped.find(
          (e) =>
            e.status === 'scheduled' && e.title.toLowerCase().includes(tl),
        );
        if (match) {
          cancelled.push(await this.agenda.cancelEvent(subscriberId, match.id));
        } else {
          missed.push(t);
        }
      }
      this.logger.log(
        `Bulk-cancelled ${cancelled.length} titled events; missed ${missed.length}`,
      );
      return {
        success: true,
        data: { cancelled, count: cancelled.length, missed, bulk: true },
      };
    }

    // Single-event path (unchanged).
    const eventId = await this.resolveEventId(subscriberId, data, ctx);
    if (!eventId) {
      throw new BusinessRuleError(
        'RECORD_NOT_FOUND',
        'Could not locate a matching event to cancel',
      );
    }
    const event = await this.agenda.cancelEvent(subscriberId, eventId);
    return { success: true, data: event };
  }

  /**
   * Find a subscriber's event by direct UUID (rare — GPT almost never
   * knows it) or by a combination of date + title hints from the user.
   * Returns the event id or null when nothing matches.
   */
  private async resolveEventId(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<string | null> {
    const direct = data.event_id as string | undefined;
    if (direct) return direct;

    const dateHint = this.resolveOptionalDate(data.date, ctx);
    const titleHint = (data.title as string | undefined)?.toLowerCase();

    // Pull a short list of upcoming events and filter in code so the
    // matching logic stays simple and readable. For typical inboxes
    // (≤ 50 upcoming events) this is fine.
    const candidates = await this.agenda.findUpcoming(subscriberId, 50);
    const scoped = dateHint
      ? candidates.filter((e) => e.event_date === dateHint)
      : candidates;
    if (titleHint) {
      const exact = scoped.find((e) =>
        e.title.toLowerCase().includes(titleHint),
      );
      if (exact) return exact.id;
    }
    if (scoped.length === 1) return scoped[0].id;
    if (!dateHint && !titleHint && candidates.length === 1)
      return candidates[0].id;
    return null;
  }

  private async updateEvent(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    const eventId = await this.resolveEventId(subscriberId, data, ctx);
    if (!eventId) {
      throw new BusinessRuleError(
        'RECORD_NOT_FOUND',
        'Could not locate a matching event to update',
      );
    }
    const updateData: Record<string, unknown> = {};
    const newDate = this.resolveOptionalDate(data.date, ctx);
    if (newDate) updateData.event_date = newDate;
    const newTime = this.pickTime(data);
    if (newTime) {
      updateData.event_time = newTime;
    } else if (data.time || data.event_time || data.start_time) {
      throw new UserInputError(
        'INVALID_TIME',
        `Could not parse time: ${String(data.time ?? data.event_time ?? data.start_time)}`,
      );
    }
    if (data.location) updateData.location = data.location;
    if (data.title) updateData.title = data.title;

    const event = await this.agenda.updateEvent(
      subscriberId,
      eventId,
      updateData,
    );
    return { success: true, data: event };
  }

  private async querySchedule(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    const normalized: Record<string, unknown> = { ...data };
    if (data.date) normalized.date = this.requireDate(data.date, ctx);
    if (data.start_date)
      normalized.start_date = this.requireDate(data.start_date, ctx);
    if (data.end_date)
      normalized.end_date = this.requireDate(data.end_date, ctx);
    const result = await this.analytics.handleQuery(
      subscriberId,
      'SCHEDULE_QUERY',
      normalized,
      ctx.language,
    );
    return { success: true, data: result };
  }

  private async registerIncome(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    const amount = this.requireAmount(data.amount);
    const recordDate =
      this.resolveOptionalDate(data.date, ctx) ?? todayInZone(ctx.timezone);
    const description = data.description as string | undefined;
    // Server-side safety net: GPT often forgets to populate
    // reference_person. If empty, regex-extract from description.
    const refPerson =
      (data.reference_person as string | undefined)?.trim() ||
      extractReferencePerson(description) ||
      undefined;
    if (await this.isLikelyDuplicateFinance(subscriberId, 'income', amount, recordDate, description)) {
      this.logger.warn(
        `Skipping duplicate income create: ${amount} on ${recordDate} (${description ?? ''})`,
      );
      return {
        success: true,
        data: { skipped: true, reason: 'duplicate' },
      };
    }
    const record = await this.financial.createRecord(subscriberId, {
      type: 'income',
      amount,
      description,
      category: data.category as string | undefined,
      reference_person: refPerson,
      record_date: recordDate,
    });
    return { success: true, data: record };
  }

  private async registerExpense(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    const amount = this.requireAmount(data.amount);
    const recordDate =
      this.resolveOptionalDate(data.date, ctx) ?? todayInZone(ctx.timezone);
    const description = data.description as string | undefined;
    const refPerson =
      (data.reference_person as string | undefined)?.trim() ||
      extractReferencePerson(description) ||
      undefined;
    if (await this.isLikelyDuplicateFinance(subscriberId, 'expense', amount, recordDate, description)) {
      this.logger.warn(
        `Skipping duplicate expense create: ${amount} on ${recordDate} (${description ?? ''})`,
      );
      return {
        success: true,
        data: { skipped: true, reason: 'duplicate' },
      };
    }
    const record = await this.financial.createRecord(subscriberId, {
      type: 'expense',
      amount,
      description,
      category: data.category as string | undefined,
      reference_person: refPerson,
      record_date: recordDate,
    });
    return { success: true, data: record };
  }

  /**
   * Dedupe guard for FINANCE_INCOME / FINANCE_EXPENSE. Prevents the
   * "user said R$767 then corrected to R$767 again" double-insert
   * pattern Junior hit (May 2026 audit). Considers a record a duplicate
   * if there's a row of the same type+amount+date within the last 60s
   * on the same subscriber. Description similarity is NOT required —
   * the strict triple (type, amount, date) within a minute is a strong
   * enough signal.
   */
  private async isLikelyDuplicateFinance(
    subscriberId: string,
    type: 'income' | 'expense',
    amount: number,
    recordDate: string,
    _description: string | undefined,
  ): Promise<boolean> {
    try {
      return await this.financial.existsRecentDuplicate(subscriberId, {
        type,
        amount,
        record_date: recordDate,
        within_seconds: 60,
      });
    } catch {
      // Never block a create on a dedupe-check failure — log and proceed.
      return false;
    }
  }

  private async queryFinances(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    const normalized: Record<string, unknown> = { ...data };
    if (data.start_date)
      normalized.start_date = this.requireDate(data.start_date, ctx);
    if (data.end_date)
      normalized.end_date = this.requireDate(data.end_date, ctx);
    const result = await this.analytics.handleQuery(
      subscriberId,
      'FINANCE_QUERY',
      normalized,
      ctx.language,
    );
    return { success: true, data: result };
  }

  /**
   * REPORT_QUERY → analytics.queryReport, which computes a full
   * business summary for the requested period and returns a
   * pre-formatted WhatsApp text in `data.data.formattedText`. The
   * orchestrator routes that text straight to the customer without
   * running it through the LLM summarizer, so the numbers can't
   * hallucinate.
   */
  private async queryReport(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    const normalized: Record<string, unknown> = { ...data };
    if (data.start_date)
      normalized.start_date = this.requireDate(data.start_date, ctx);
    if (data.end_date)
      normalized.end_date = this.requireDate(data.end_date, ctx);
    const result = await this.analytics.handleQuery(
      subscriberId,
      'REPORT_QUERY',
      normalized,
      ctx.language,
    );
    return { success: true, data: result };
  }

  private async createBudget(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    if (!data.items || !Array.isArray(data.items)) {
      return { success: true, data: { needsMoreInfo: true } };
    }

    const clientName = (data.client_name as string | undefined)?.trim();
    const clientPhone = data.client_phone as string | undefined;
    const clientEmail = data.client_email as string | undefined;

    // Link the budget to a clients-table record (CRM). If the named
    // client doesn't exist yet, create it — so the per-client history on
    // the dashboard fills in naturally as budgets are generated. Failure
    // here must not block budget creation.
    let clientId: string | undefined;
    if (clientName) {
      try {
        const client = await this.clients.findOrCreate(
          subscriberId,
          clientName,
          { phone: clientPhone, email: clientEmail },
        );
        clientId = client.id;
      } catch (err) {
        this.logger.warn(
          `Client link failed for "${clientName}": ` +
            `${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    // Catalog price override: when a line description matches a stored
    // product/service, trust the catalog's unit price over whatever the
    // LLM extracted. Best-effort — if the lookup fails or there's no
    // match, the LLM-extracted price stands.
    const rawItems = data.items as Array<{
      description: string;
      quantity: number;
      unit_price: number;
    }>;
    const items = await Promise.all(
      rawItems.map(async (item) => {
        if (!item?.description) return item;
        try {
          const product = await this.products.findByName(
            subscriberId,
            item.description,
          );
          if (product && typeof product.price === 'number') {
            return { ...item, unit_price: Number(product.price) };
          }
        } catch {
          /* fall through to the LLM-extracted price */
        }
        return item;
      }),
    );

    const budget = await this.budget.create(subscriberId, {
      document_type: 'budget',
      client_id: clientId,
      client_name: clientName,
      client_phone: clientPhone,
      client_email: clientEmail,
      items,
      description: data.description as string | undefined,
      notes: data.notes as string | undefined,
      valid_until: this.resolveValidUntil(data.valid_until, ctx),
      // Server resolves the math — see budget.service.create.
      discount_amount:
        typeof data.discount_amount === 'number'
          ? (data.discount_amount as number)
          : undefined,
      discount_percentage:
        typeof data.discount_percentage === 'number'
          ? (data.discount_percentage as number)
          : undefined,
    });

    // Generate the PDF + upload to S3 so we can attach it to the WhatsApp
    // reply. Failure to render the PDF must not break the whole reply —
    // log and return the budget without a pdf_url; the orchestrator falls
    // back to a text confirmation.
    let pdfUrl: string | undefined;
    try {
      pdfUrl = await this.budget.generatePdf(subscriberId, budget.id);
    } catch (err) {
      this.logger.warn(
        `PDF generation failed for budget ${budget.id}: ` +
          `${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return {
      success: true,
      data: { ...budget, pdf_url: pdfUrl ?? budget.pdf_url ?? null },
    };
  }

  private async queryBudgets(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    const normalized: Record<string, unknown> = { ...data };
    if (data.start_date)
      normalized.start_date = this.requireDate(data.start_date, ctx);
    if (data.end_date)
      normalized.end_date = this.requireDate(data.end_date, ctx);
    const result = await this.analytics.handleQuery(
      subscriberId,
      'BUDGET_QUERY',
      normalized,
      ctx.language,
    );
    return { success: true, data: result };
  }

  /**
   * Catalog lookup: GPT extracts the user's noun phrase as
   * `product_name`; we resolve it against the subscriber's catalog
   * (case-insensitive). When nothing matches we still return success
   * with `data: null` so the orchestrator can short-circuit with a
   * "not in your catalog" reply instead of letting the LLM invent a
   * price.
   */
  private async queryProduct(
    subscriberId: string,
    data: Record<string, unknown>,
  ): Promise<ActionResult> {
    const rawName = (data.product_name ?? data.name ?? data.query) as
      | string
      | undefined;
    if (!rawName || !rawName.trim()) {
      return { success: true, data: null };
    }
    const product = await this.products.findByName(subscriberId, rawName);
    return { success: true, data: product };
  }

  /**
   * Catalog lookup for a client: GPT extracts `client_name` (and
   * sometimes a phone). We resolve it against the clients table and
   * return the record plus budget totals — so the AI can answer
   * "dados da Maria" and "quanto a Maria me deve". `data: null` when no
   * match, so the orchestrator can short-circuit with a clean reply.
   */
  private async queryClient(
    subscriberId: string,
    data: Record<string, unknown>,
  ): Promise<ActionResult> {
    const name = (data.client_name ?? data.name ?? data.query) as
      | string
      | undefined;
    const phone = (data.client_phone ?? data.phone) as string | undefined;
    if ((!name || !name.trim()) && !phone) {
      return { success: true, data: null };
    }
    const client = await this.clients.resolveClient(subscriberId, {
      name: name?.trim(),
      phone,
    });
    if (!client) return { success: true, data: null };
    const summary = await this.clients.getSummary(subscriberId, client.id);
    return { success: true, data: summary };
  }

  /**
   * CLIENT_PHOTO_SET — set or update a client's avatar via the
   * WhatsApp bot. Two modes:
   *
   *   1. mediaId already present (single-turn: photo + caption like
   *      "foto da Maria"). Resolve the client by name, download the
   *      bytes, push to S3, persist the key.
   *   2. mediaId missing (two-turn: user only said the words). Return
   *      a "needsPhoto" sentinel so the orchestrator can persist the
   *      pending client_id in conversation metadata and reply
   *      "Manda a foto agora 📸". The inbound processor will pick up
   *      the next image and call applyPendingClientPhoto().
   *
   * Disambiguation: when the name matches 2+ active clients, returns
   * a "needsDisambiguation" payload with the candidates so the
   * orchestrator can ask "Tenho 2 Marias: …".
   */
  private async setClientPhoto(
    subscriberId: string,
    data: Record<string, unknown>,
    ctx: ActionContext,
  ): Promise<ActionResult> {
    const name = (data.client_name ?? data.name) as string | undefined;
    if (!name || !name.trim()) {
      throw new UserInputError(
        'MISSING_REQUIRED_FIELD',
        'Client name is required to set a photo',
      );
    }

    // 1+ matches by partial name. We use listByNameMatch (not
    // resolveClient) so we can detect the ambiguous case explicitly.
    const matches = await this.clients.listByNameMatch(
      subscriberId,
      name.trim(),
    );

    if (matches.length === 0) {
      return {
        success: true,
        data: { state: 'not_found', client_name: name.trim() },
      };
    }
    if (matches.length > 1) {
      // Same-prefix shortcut: if one of them is an exact case-insensitive
      // match, use it. Otherwise return all candidates for disambiguation.
      const exact = matches.find(
        (c) => c.name.toLowerCase() === name.trim().toLowerCase(),
      );
      if (!exact) {
        return {
          success: true,
          data: {
            state: 'ambiguous',
            client_name: name.trim(),
            candidates: matches.map((c) => ({
              id: c.id,
              name: c.name,
              phone: c.phone,
            })),
          },
        };
      }
    }
    const client = matches.find(
      (c) => c.name.toLowerCase() === name.trim().toLowerCase(),
    ) ?? matches[0];

    // Two-turn path: no mediaId yet → tell the caller to remember the
    // pending client_id and prompt the user for the photo.
    if (!ctx.mediaId) {
      return {
        success: true,
        data: {
          state: 'needs_photo',
          client_id: client.id,
          client_name: client.name,
        },
      };
    }

    // Single-turn path: download from WhatsApp and persist.
    const updated = await this.applyClientPhoto(
      subscriberId,
      client.id,
      ctx.mediaId,
    );
    return {
      success: true,
      data: {
        state: 'saved',
        client_id: updated.id,
        client_name: updated.name,
      },
    };
  }

  /**
   * Public helper used by the inbound processor when an image
   * arrives and a pending CLIENT_PHOTO_SET state is on the
   * conversation. Downloads the WhatsApp media, pushes to S3, and
   * persists the avatar key on the client row. Throws on failure
   * so the caller can surface a friendly error to the user.
   */
  async applyClientPhoto(
    subscriberId: string,
    clientId: string,
    mediaId: string,
  ): Promise<{ id: string; name: string }> {
    // processAndStoreImage handles WhatsApp media URL resolve +
    // download + S3 upload, returning the bare S3 key.
    const key = await this.media.processAndStoreImage(
      mediaId,
      subscriberId,
      `clients/${clientId}`,
    );
    const updated = await this.clients.setAvatar(subscriberId, clientId, key);
    this.logger.log(
      `Client photo updated: subscriber=${subscriberId} client=${clientId}`,
    );
    // Broadcast to any open Clientes page on this subscriber's account
    // so the new photo appears without an F5. We sign the URL first so
    // the listener gets a usable src directly. Best-effort: a websocket
    // emit failure must not break the WhatsApp reply path.
    try {
      const signed = await this.clients.withSignedAvatar(updated);
      this.events.emitClientUpdated(subscriberId, signed);
    } catch (err) {
      this.logger.warn(
        `Failed to emit client:updated for ${clientId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
    return { id: updated.id, name: updated.name };
  }

  private async queryProfile(
    subscriberId: string,
    data: Record<string, unknown>,
  ): Promise<ActionResult> {
    const subscriber = await this.subscribers.findById(subscriberId);
    if (!subscriber) {
      throw new BusinessRuleError('RECORD_NOT_FOUND', 'Subscriber not found');
    }
    const field = (data.field as string | undefined)?.toLowerCase();

    const allFields = {
      business_name: subscriber.business_name,
      owner_name: subscriber.owner_name,
      email: subscriber.email,
      phone: subscriber.phone,
      address: subscriber.address,
      preferred_language: subscriber.preferred_language,
      status: subscriber.status,
      logo_url: await signS3GetUrl(subscriber.logo_url),
      plan: subscriber.plan?.name ?? null,
    };

    // If a specific field is requested, return just that.
    if (field && field in allFields) {
      return {
        success: true,
        data: {
          field,
          value: (allFields as Record<string, unknown>)[field],
        },
      };
    }

    return { success: true, data: allFields };
  }

  private async updateProfile(
    subscriberId: string,
    data: Record<string, unknown>,
  ): Promise<ActionResult> {
    const update: Record<string, unknown> = {};
    if (data.business_name) {
      update.business_name = data.business_name;
    }
    if (data.owner_name) {
      update.owner_name = data.owner_name;
    }
    // Sanitize optional text fields — GPT sometimes writes literal
    // "Skipped" / "pular" / "n/a" when the user opts out. Never persist
    // those markers; treat them as null so the PDF footer stays clean.
    const email = this.sanitizeOptional(data.email);
    if (email !== null) update.email = email;
    const address = this.sanitizeOptional(data.address);
    if (address !== null) update.address = address;

    if (Object.keys(update).length > 0) {
      await this.subscribers.update(subscriberId, update);
    }
    return { success: true };
  }

  /**
   * Strip GPT skip-marker placeholders from optional free-text fields.
   * Returns null when the input is empty or a known skip marker, so
   * callers can treat it as "not provided" and skip the DB update.
   */
  private sanitizeOptional(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    const trimmed = String(raw).trim();
    if (trimmed === '') return null;
    const normalized = trimmed
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
    const skipMarkers = new Set([
      'skip', 'skipped', 'pular', 'pulado', 'saltar', 'saltado',
      'none', 'n/a', 'na', 'null', 'nulo', 'undefined', '-', '—',
      'no', 'nao', 'não', 'omitir', 'omitido',
    ]);
    if (skipMarkers.has(normalized)) return null;
    return trimmed;
  }

  /**
   * Resolve a validity period from GPT output into a YYYY-MM-DD date.
   * Accepts:
   *   - ISO date string ("2026-05-10", "10/05/2026")
   *   - Plain number or "N dias/days/días" → today + N days
   */
  private resolveValidUntil(
    raw: unknown,
    ctx: ActionContext,
  ): string | undefined {
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return undefined;
    }
    const s = String(raw).trim();

    // "7", "7 dias", "30 days", "15 días"
    const daysMatch = s.match(/^(\d+)(\s*(dias?|days?|d[ií]as?))?$/i);
    if (daysMatch) {
      const n = parseInt(daysMatch[1], 10);
      if (n > 0 && n <= 365) {
        const d = new Date();
        d.setDate(d.getDate() + n);
        return d.toISOString().split('T')[0];
      }
    }

    // Otherwise treat as a date string
    try {
      return this.resolveOptionalDate(s, ctx);
    } catch {
      return undefined;
    }
  }

  private async changeLanguage(
    subscriberId: string,
    data: Record<string, unknown>,
  ): Promise<ActionResult> {
    const language = data.language as string;
    const validLanguages = ['es', 'en', 'pt-BR'];

    if (!language || !validLanguages.includes(language)) {
      throw new UserInputError(
        'MISSING_REQUIRED_FIELD',
        `Invalid language code: "${String(language)}"`,
      );
    }

    await this.subscribers.update(subscriberId, {
      preferred_language: language,
    });
    return { success: true };
  }
}

// silence unused-import warnings while keeping classes available for
// future handlers that may need to throw them directly.
void SystemError;
