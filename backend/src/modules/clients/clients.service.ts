import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Client } from '../../database/entities/client.entity';
import { Budget } from '../../database/entities/budget.entity';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { signS3GetUrl } from '../../common/s3.util';

export interface ClientFilters {
  search?: string;
  activeOnly?: boolean;
}

export interface ClientSummary {
  client: Client;
  budgets_total: number;
  budgets_count: number;
  pending_total: number;
  pending_count: number;
}

@Injectable()
export class ClientsService {
  constructor(
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
    @InjectRepository(Budget)
    private readonly budgetRepo: Repository<Budget>,
  ) {}

  async findAll(
    subscriberId: string,
    filters: ClientFilters = {},
  ): Promise<Client[]> {
    const qb = this.clientRepo
      .createQueryBuilder('c')
      .where('c.subscriber_id = :subscriberId', { subscriberId });

    if (filters.activeOnly !== false) {
      qb.andWhere('c.is_active = TRUE');
    }
    if (filters.search) {
      qb.andWhere(
        '(LOWER(c.name) LIKE :s OR c.phone LIKE :sRaw OR LOWER(c.email) LIKE :s OR c.document LIKE :sRaw)',
        {
          s: `%${filters.search.toLowerCase()}%`,
          sRaw: `%${filters.search}%`,
        },
      );
    }

    qb.orderBy('c.name', 'ASC');
    return qb.getMany();
  }

  async findById(subscriberId: string, clientId: string): Promise<Client> {
    const client = await this.clientRepo.findOne({
      where: { id: clientId, subscriber_id: subscriberId },
    });
    if (!client) {
      throw new NotFoundException('Cliente não encontrado.');
    }
    return client;
  }

  /**
   * Case-insensitive lookup by name — used by the AI ("dados da Maria").
   * Returns the first match; if the subscriber has two "Maria"s this
   * picks the most recently updated one.
   */
  async findByName(
    subscriberId: string,
    name: string,
  ): Promise<Client | null> {
    return this.clientRepo
      .createQueryBuilder('c')
      .where('c.subscriber_id = :subscriberId', { subscriberId })
      .andWhere('LOWER(c.name) = LOWER(:name)', { name: name.trim() })
      .andWhere('c.is_active = TRUE')
      .orderBy('c.updated_at', 'DESC')
      .getOne();
  }

  /** Best-effort fuzzy lookup: exact name, then name-contains, then phone. */
  async resolveClient(
    subscriberId: string,
    hint: { name?: string; phone?: string },
  ): Promise<Client | null> {
    if (hint.name) {
      const exact = await this.findByName(subscriberId, hint.name);
      if (exact) return exact;
      const partial = await this.clientRepo
        .createQueryBuilder('c')
        .where('c.subscriber_id = :subscriberId', { subscriberId })
        .andWhere('LOWER(c.name) LIKE :s', {
          s: `%${hint.name.trim().toLowerCase()}%`,
        })
        .andWhere('c.is_active = TRUE')
        .orderBy('c.updated_at', 'DESC')
        .getOne();
      if (partial) return partial;
    }
    if (hint.phone) {
      const digits = hint.phone.replace(/\D/g, '');
      if (digits.length >= 8) {
        return this.clientRepo
          .createQueryBuilder('c')
          .where('c.subscriber_id = :subscriberId', { subscriberId })
          .andWhere("regexp_replace(c.phone, '\\D', '', 'g') LIKE :p", {
            p: `%${digits}%`,
          })
          .andWhere('c.is_active = TRUE')
          .getOne();
      }
    }
    return null;
  }

  /** Client record + budget totals (all-time and still-open). */
  async getSummary(
    subscriberId: string,
    clientId: string,
  ): Promise<ClientSummary> {
    const client = await this.findById(subscriberId, clientId);

    const row = await this.budgetRepo
      .createQueryBuilder('b')
      .select('COALESCE(SUM(b.total_amount), 0)', 'budgets_total')
      .addSelect('COUNT(*)', 'budgets_count')
      .addSelect(
        `COALESCE(SUM(CASE WHEN b.status IN ('draft','sent') THEN b.total_amount ELSE 0 END), 0)`,
        'pending_total',
      )
      .addSelect(
        `COUNT(*) FILTER (WHERE b.status IN ('draft','sent'))`,
        'pending_count',
      )
      .where('b.subscriber_id = :subscriberId', { subscriberId })
      .andWhere('b.client_id = :clientId', { clientId })
      .getRawOne<{
        budgets_total: string;
        budgets_count: string;
        pending_total: string;
        pending_count: string;
      }>();

    return {
      client,
      budgets_total: parseFloat(row?.budgets_total ?? '0'),
      budgets_count: parseInt(row?.budgets_count ?? '0', 10),
      pending_total: parseFloat(row?.pending_total ?? '0'),
      pending_count: parseInt(row?.pending_count ?? '0', 10),
    };
  }

  async create(
    subscriberId: string,
    data: CreateClientDto,
  ): Promise<Client> {
    const existing = await this.findByName(subscriberId, data.name);
    if (existing) {
      throw new ConflictException('Já existe um cliente com esse nome.');
    }
    const client = this.clientRepo.create({
      subscriber_id: subscriberId,
      name: data.name.trim(),
      phone: data.phone ?? null,
      email: data.email ?? null,
      document: data.document ?? null,
      address: data.address ?? null,
      notes: data.notes ?? null,
    });
    return this.clientRepo.save(client);
  }

  /**
   * Get an existing client by name or create one. Used by the budget flow
   * so "orçamento pra Maria Clara" links to (or creates) her record.
   */
  async findOrCreate(
    subscriberId: string,
    name: string,
    extra?: { phone?: string; email?: string },
  ): Promise<Client> {
    const existing = await this.findByName(subscriberId, name);
    if (existing) {
      // Backfill phone/email if we have them and the record doesn't.
      let dirty = false;
      if (extra?.phone && !existing.phone) {
        existing.phone = extra.phone;
        dirty = true;
      }
      if (extra?.email && !existing.email) {
        existing.email = extra.email;
        dirty = true;
      }
      return dirty ? this.clientRepo.save(existing) : existing;
    }
    const client = this.clientRepo.create({
      subscriber_id: subscriberId,
      name: name.trim(),
      phone: extra?.phone ?? null,
      email: extra?.email ?? null,
    });
    return this.clientRepo.save(client);
  }

  async update(
    subscriberId: string,
    clientId: string,
    data: UpdateClientDto,
  ): Promise<Client> {
    const client = await this.findById(subscriberId, clientId);

    if (data.name !== undefined && data.name.trim() !== client.name) {
      const conflict = await this.findByName(subscriberId, data.name);
      if (conflict && conflict.id !== clientId) {
        throw new ConflictException('Já existe um cliente com esse nome.');
      }
      client.name = data.name.trim();
    }
    if (data.phone !== undefined) client.phone = data.phone ?? null;
    if (data.email !== undefined) client.email = data.email ?? null;
    if (data.document !== undefined) client.document = data.document ?? null;
    if (data.address !== undefined) client.address = data.address ?? null;
    if (data.notes !== undefined) client.notes = data.notes ?? null;
    if (data.is_active !== undefined) client.is_active = data.is_active;

    return this.clientRepo.save(client);
  }

  async remove(subscriberId: string, clientId: string): Promise<void> {
    const client = await this.findById(subscriberId, clientId);
    // Soft delete — budgets keep their client_id (FK is ON DELETE SET NULL
    // for hard deletes, but soft-delete leaves the row, so links survive).
    await this.clientRepo.softRemove(client);
  }

  /**
   * All candidates that match a name hint — used by the WhatsApp avatar
   * flow to disambiguate when Janete says "foto da Maria" but has two
   * Marias in the CRM. Tries exact, then partial; returns up to 5.
   */
  async listByNameMatch(
    subscriberId: string,
    name: string,
  ): Promise<Client[]> {
    const trimmed = name.trim();
    if (!trimmed) return [];
    return this.clientRepo
      .createQueryBuilder('c')
      .where('c.subscriber_id = :subscriberId', { subscriberId })
      .andWhere('LOWER(c.name) LIKE :s', { s: `%${trimmed.toLowerCase()}%` })
      .andWhere('c.is_active = TRUE')
      .orderBy('c.updated_at', 'DESC')
      .limit(5)
      .getMany();
  }

  /**
   * Persist a new avatar S3 key on the client row. The caller (action
   * executor) is responsible for downloading the WhatsApp media and
   * uploading to S3 first; this is just the DB update.
   */
  async setAvatar(
    subscriberId: string,
    clientId: string,
    avatarKey: string,
  ): Promise<Client> {
    const client = await this.findById(subscriberId, clientId);
    client.avatar_url = avatarKey;
    return this.clientRepo.save(client);
  }

  /**
   * Replace the stored `avatar_url` (a bare S3 key) on a client object
   * with a freshly signed GET URL. Call this only on objects headed
   * straight to the response — never before a `.save()`, or the
   * signed URL gets persisted into the DB.
   */
  async withSignedAvatar(client: Client): Promise<Client> {
    if (client.avatar_url) {
      client.avatar_url = await signS3GetUrl(client.avatar_url);
    }
    return client;
  }

  /** Convenience wrapper that signs a whole list. */
  async withSignedAvatars(clients: Client[]): Promise<Client[]> {
    await Promise.all(clients.map((c) => this.withSignedAvatar(c)));
    return clients;
  }
}
