import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import {
  Subscriber,
  Subscription,
  Payment,
  UsageTracking,
  AuditLog,
  ConversationHistory,
  AccountUser,
} from '../../database/entities';
import { AdminSubscriberFiltersDto } from './dto/admin-subscriber-filters.dto';
import { signS3GetUrl } from '../../common/s3.util';

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SubscriberDetail {
  subscriber: Subscriber;
  subscription: Subscription | null;
  usage: UsageTracking | null;
  recentPayments: Payment[];
  messageCount: number;
  recentConversations: ConversationHistory[];
}

@Injectable()
export class AdminSubscribersService {
  constructor(
    @InjectRepository(Subscriber)
    private readonly subscriberRepo: Repository<Subscriber>,
    @InjectRepository(Subscription)
    private readonly subscriptionRepo: Repository<Subscription>,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    @InjectRepository(UsageTracking)
    private readonly usageRepo: Repository<UsageTracking>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepo: Repository<AuditLog>,
    @InjectRepository(ConversationHistory)
    private readonly conversationRepo: Repository<ConversationHistory>,
    @InjectRepository(AccountUser)
    private readonly accountUserRepo: Repository<AccountUser>,
  ) {}

  async findAll(
    filters: AdminSubscriberFiltersDto,
  ): Promise<PaginatedResult<Subscriber>> {
    const { search, status, page, limit, sortBy, sortOrder } = filters;

    const qb: SelectQueryBuilder<Subscriber> = this.subscriberRepo
      .createQueryBuilder('s')
      .select([
        's.id',
        's.phone',
        's.business_name',
        's.owner_name',
        's.email',
        's.address',
        's.logo_url',
        's.preferred_language',
        's.status',
        's.plan_id',
        's.onboarding_completed_at',
        's.created_at',
        's.updated_at',
      ])
      .leftJoinAndSelect('s.plan', 'plan');

    if (search) {
      qb.andWhere(
        '(s.business_name ILIKE :search OR s.owner_name ILIKE :search OR s.phone ILIKE :search OR s.email ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    if (status) {
      qb.andWhere('s.status = :status', { status });
    }

    const validSortFields: Record<string, string> = {
      created_at: 's.created_at',
      business_name: 's.business_name',
      owner_name: 's.owner_name',
      status: 's.status',
    };

    const sortField = validSortFields[sortBy ?? 'created_at'] ?? 's.created_at';
    const order = sortOrder === 'ASC' ? 'ASC' : 'DESC';
    qb.orderBy(sortField, order);

    qb.skip((page - 1) * limit).take(limit);

    const [data, total] = await qb.getManyAndCount();

    // `logo_url` is stored as a bare S3 key — sign a fresh GET URL so the
    // admin UI can render it (the bucket has Block Public Access on).
    await Promise.all(
      data.map(async (s) => {
        s.logo_url = await signS3GetUrl(s.logo_url);
      }),
    );

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getDetail(id: string): Promise<SubscriberDetail> {
    const subscriber = await this.subscriberRepo.findOne({
      where: { id },
      relations: ['plan'],
      select: {
        id: true,
        phone: true,
        business_name: true,
        owner_name: true,
        email: true,
        address: true,
        logo_url: true,
        preferred_language: true,
        status: true,
        plan_id: true,
        onboarding_completed_at: true,
        created_at: true,
        updated_at: true,
      },
    });

    if (!subscriber) {
      throw new NotFoundException(`Subscriber ${id} not found`);
    }

    subscriber.logo_url = await signS3GetUrl(subscriber.logo_url);

    const subscription = await this.subscriptionRepo.findOne({
      where: { subscriber_id: id },
      relations: ['plan'],
      order: { created_at: 'DESC' },
    });

    const currentMonth = new Date().toISOString().slice(0, 7) + '-01';
    const usage = await this.usageRepo.findOne({
      where: { subscriber_id: id, month: currentMonth },
    });

    const recentPayments = await this.paymentRepo
      .createQueryBuilder('p')
      .innerJoin('p.subscription', 'sub')
      .where('sub.subscriber_id = :id', { id })
      .orderBy('p.created_at', 'DESC')
      .limit(5)
      .getMany();

    const messageCount = await this.conversationRepo.count({
      where: { subscriber_id: id },
    });

    const recentConversations = await this.conversationRepo.find({
      where: { subscriber_id: id },
      order: { created_at: 'DESC' },
      take: 20,
    });

    return {
      subscriber,
      subscription,
      usage,
      recentPayments,
      messageCount,
      recentConversations,
    };
  }

  async activate(id: string): Promise<Subscriber> {
    const subscriber = await this.findSubscriberOrFail(id);
    subscriber.status = 'active';
    const saved = await this.subscriberRepo.save(subscriber);
    await this.createAuditEntry(id, 'subscriber_activated');
    return saved;
  }

  async suspend(id: string): Promise<Subscriber> {
    const subscriber = await this.findSubscriberOrFail(id);
    subscriber.status = 'suspended';
    const saved = await this.subscriberRepo.save(subscriber);
    await this.createAuditEntry(id, 'subscriber_suspended');
    return saved;
  }

  async deactivate(id: string): Promise<Subscriber> {
    const subscriber = await this.findSubscriberOrFail(id);
    subscriber.status = 'cancelled';
    const saved = await this.subscriberRepo.save(subscriber);
    await this.createAuditEntry(id, 'subscriber_deactivated');
    return saved;
  }

  /**
   * Admin-side patch for a subscriber's identity fields. Janete's May
   * 21 ask: subscribers who skipped the email step during onboarding
   * (or any field that needs correcting) need an admin-editable form
   * here. Only updates fields that are explicitly present in the dto
   * — undefined keys are left alone.
   *
   * Phone is special: it's the WhatsApp unique key, so we never
   * accept a phone update from the admin UI without a deliberate
   * follow-up (would orphan the WhatsApp conversation). Phone edits
   * stay manual / SQL for now.
   */
  async updateProfile(
    id: string,
    data: {
      business_name?: string | null;
      owner_name?: string | null;
      email?: string | null;
      address?: string | null;
    },
  ): Promise<Subscriber> {
    const subscriber = await this.findSubscriberOrFail(id);
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const key of [
      'business_name',
      'owner_name',
      'email',
      'address',
    ] as const) {
      if (data[key] === undefined) continue;
      const next = data[key]?.trim() === '' ? null : data[key];
      if (subscriber[key] === next) continue;
      before[key] = subscriber[key];
      after[key] = next;
      subscriber[key] = next ?? null;
    }
    const saved = await this.subscriberRepo.save(subscriber);
    if (Object.keys(after).length > 0) {
      await this.createAuditEntry(id, 'subscriber_profile_updated', {
        before,
        after,
      });
    }
    return saved;
  }

  async resetPassword(id: string): Promise<{ temporary_password: string }> {
    const subscriber = await this.findSubscriberOrFail(id);
    const temporary = crypto.randomBytes(6).toString('hex');
    const hash = await bcrypt.hash(temporary, 10);

    // Multi-user: reset the OWNER's password (members get their own
    // reset via the dashboard, not via admin). Falls back to the legacy
    // subscribers.password_hash column too so a freshly migrated
    // account that hasn't been re-saved through account_users still
    // works.
    const owner = await this.accountUserRepo.findOne({
      where: { subscriber_id: id, role: 'owner' },
    });
    if (owner) {
      await this.accountUserRepo.update(owner.id, { password_hash: hash });
    }
    subscriber.password_hash = hash;
    await this.subscriberRepo.save(subscriber);
    await this.createAuditEntry(id, 'subscriber_password_reset');
    return { temporary_password: temporary };
  }

  async getLogs(
    id: string,
    page = 1,
    limit = 50,
  ): Promise<{ data: AuditLog[]; total: number }> {
    const [data, total] = await this.auditLogRepo.findAndCount({
      where: { subscriber_id: id },
      order: { created_at: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total };
  }

  private async findSubscriberOrFail(id: string): Promise<Subscriber> {
    const subscriber = await this.subscriberRepo.findOne({ where: { id } });
    if (!subscriber) {
      throw new NotFoundException(`Subscriber ${id} not found`);
    }
    return subscriber;
  }

  private async createAuditEntry(
    subscriberId: string,
    action: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    const entry = this.auditLogRepo.create({
      subscriber_id: subscriberId,
      action,
      entity_type: 'subscriber',
      entity_id: subscriberId,
      // The metadata column is JSONB on the audit_log table — TypeORM
      // serializes it transparently. We store the before/after diff
      // so support can later see exactly what an admin edit changed.
      ...(metadata ? { metadata } : {}),
    });
    await this.auditLogRepo.save(entry);
  }
}
