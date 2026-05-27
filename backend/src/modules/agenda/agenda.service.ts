import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { Event } from '../../database/entities/event.entity';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { EventsGateway } from '../websocket/events.gateway';

export interface PaginatedEvents {
  data: Event[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

@Injectable()
export class AgendaService {
  constructor(
    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,
    private readonly events: EventsGateway,
  ) {}

  async createEvent(
    subscriberId: string,
    data: CreateEventDto,
  ): Promise<Event> {
    const event = this.eventRepo.create({
      ...data,
      subscriber_id: subscriberId,
      status: 'scheduled',
    });
    const saved = await this.eventRepo.save(event);
    // Live update for any open calendar / dashboard / notifications.
    // Best-effort: websocket failure must not break the create.
    try {
      this.events.emitEventCreated(subscriberId, saved);
    } catch {
      /* websocket optional */
    }
    return saved;
  }

  /**
   * Returns the existing duplicate event if there's already a
   * `scheduled` event with the same (title, date, time-or-null) for
   * this subscriber created in the last N seconds. Used by the AI
   * orchestrator to skip the re-fire pattern where every
   * "obrigada"/"ok" follow-up triggers SCHEDULE_CREATE again.
   * (Janete's chat, May 2026 audit: 3 identical "Consulta médica"
   * rows from a single user intent.)
   */
  async existsRecentDuplicate(
    subscriberId: string,
    opts: {
      title: string;
      event_date: string;
      event_time?: string;
      within_seconds: number;
    },
  ): Promise<Event | null> {
    const cutoff = new Date(Date.now() - opts.within_seconds * 1000);
    const qb = this.eventRepo
      .createQueryBuilder('e')
      .where('e.subscriber_id = :sid', { sid: subscriberId })
      .andWhere('LOWER(e.title) = LOWER(:title)', { title: opts.title })
      .andWhere('e.event_date = :date', { date: opts.event_date })
      .andWhere("e.status = 'scheduled'")
      .andWhere('e.created_at >= :cutoff', { cutoff });
    if (opts.event_time) {
      qb.andWhere('e.event_time = :time', { time: opts.event_time });
    } else {
      qb.andWhere('e.event_time IS NULL');
    }
    return (await qb.limit(1).getOne()) ?? null;
  }

  async findById(subscriberId: string, eventId: string): Promise<Event> {
    const event = await this.eventRepo.findOne({
      where: { id: eventId, subscriber_id: subscriberId },
    });
    if (!event) {
      throw new NotFoundException('Evento não encontrado.');
    }
    return event;
  }

  async findByDate(subscriberId: string, date: string): Promise<Event[]> {
    return this.eventRepo.find({
      where: { subscriber_id: subscriberId, event_date: date },
      order: { event_time: 'ASC' },
    });
  }

  async findUpcoming(subscriberId: string, limit = 5): Promise<Event[]> {
    const today = new Date().toISOString().split('T')[0];

    return this.eventRepo.find({
      where: {
        subscriber_id: subscriberId,
        status: 'scheduled',
        event_date: MoreThanOrEqual(today),
      },
      order: { event_date: 'ASC', event_time: 'ASC' },
      take: limit,
    });
  }

  async findByDateRange(
    subscriberId: string,
    startDate: string,
    endDate: string,
  ): Promise<Event[]> {
    return this.eventRepo.find({
      where: {
        subscriber_id: subscriberId,
        event_date: Between(startDate, endDate),
      },
      order: { event_date: 'ASC', event_time: 'ASC' },
    });
  }

  async findAll(
    subscriberId: string,
    options: {
      date?: string;
      startDate?: string;
      endDate?: string;
      status?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedEvents> {
    const page = options.page ?? 1;
    const limit = options.limit ?? 20;
    const skip = (page - 1) * limit;

    const qb = this.eventRepo
      .createQueryBuilder('event')
      .where('event.subscriber_id = :subscriberId', { subscriberId });

    if (options.date) {
      qb.andWhere('event.event_date = :date', { date: options.date });
    }

    if (options.startDate && options.endDate) {
      qb.andWhere('event.event_date BETWEEN :startDate AND :endDate', {
        startDate: options.startDate,
        endDate: options.endDate,
      });
    }

    if (options.status) {
      qb.andWhere('event.status = :status', { status: options.status });
    }

    qb.orderBy('event.event_date', 'ASC')
      .addOrderBy('event.event_time', 'ASC')
      .skip(skip)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async updateEvent(
    subscriberId: string,
    eventId: string,
    data: UpdateEventDto,
  ): Promise<Event> {
    const event = await this.findById(subscriberId, eventId);

    if (event.subscriber_id !== subscriberId) {
      throw new ForbiddenException('Acesso negado.');
    }

    Object.assign(event, data);
    return this.eventRepo.save(event);
  }

  async cancelEvent(subscriberId: string, eventId: string): Promise<Event> {
    const event = await this.findById(subscriberId, eventId);
    event.status = 'cancelled';
    return this.eventRepo.save(event);
  }

  async completeEvent(subscriberId: string, eventId: string): Promise<Event> {
    const event = await this.findById(subscriberId, eventId);
    event.status = 'completed';
    return this.eventRepo.save(event);
  }

  async deleteEvent(subscriberId: string, eventId: string): Promise<void> {
    const event = await this.findById(subscriberId, eventId);
    if (event.subscriber_id !== subscriberId) {
      throw new ForbiddenException('Acesso negado.');
    }
    await this.eventRepo.remove(event);
  }

  async getMonthlyCalendar(
    subscriberId: string,
    year: number,
    month: number,
  ): Promise<Event[]> {
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    return this.findByDateRange(subscriberId, startDate, endDate);
  }
}
