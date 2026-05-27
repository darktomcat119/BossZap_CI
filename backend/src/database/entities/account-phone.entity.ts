import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Subscriber } from './subscriber.entity';

/**
 * One row per WhatsApp phone number that belongs to an account. Janete
 * (May 2026) asked for 3 phones on the same BossZap account so Junior
 * and team can each message the bot from their own number. A phone may
 * be `pending` (added via WhatsApp invite, waiting for the new owner
 * to reply CONFIRMAR) or `active` (recognized by the bot).
 */
@Entity('account_phones')
@Index('idx_account_phones_subscriber', ['subscriber_id'])
export class AccountPhone {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Subscriber, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscriber_id' })
  subscriber: Subscriber;

  @Column({ type: 'uuid' })
  subscriber_id: string;

  @Column({ type: 'varchar', length: 20, unique: true })
  @Index('idx_account_phones_phone', { unique: true })
  phone: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  label: string | null;

  @Column({ type: 'boolean', default: false })
  is_primary: boolean;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: 'active' | 'pending';

  @Column({ type: 'uuid', nullable: true })
  invited_by_user_id: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  confirmation_token: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  invited_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  activated_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
