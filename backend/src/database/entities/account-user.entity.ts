import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Subscriber } from './subscriber.entity';

/**
 * Dashboard user belonging to an account. One subscriber → many
 * account_users so a team can share access to the same BossZap account
 * with separate logins. The first user is the `owner` (created during
 * signup and migrated from subscribers.email/password_hash); additional
 * users are `member`, invited by the owner from the dashboard. Members
 * have full data access but cannot manage billing, plan, or other
 * team members — only owners can.
 */
@Entity('account_users')
@Index('idx_account_users_subscriber', ['subscriber_id'])
export class AccountUser {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Subscriber, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscriber_id' })
  subscriber: Subscriber;

  @Column({ type: 'uuid' })
  subscriber_id: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  @Index('idx_account_users_email', { unique: true })
  email: string;

  // Null while the user is `invited` and hasn't set their password yet.
  @Column({ type: 'varchar', length: 255, nullable: true })
  password_hash: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  name: string | null;

  @Column({ type: 'varchar', length: 20, default: 'member' })
  role: 'owner' | 'member';

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: 'active' | 'invited' | 'suspended';

  @Column({ type: 'uuid', nullable: true })
  invited_by_user_id: string | null;

  // Token the invitee uses to set their password and activate the
  // account. Cleared once they do.
  @Column({ type: 'varchar', length: 64, nullable: true })
  invite_token: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  invite_expires_at: Date | null;

  // Password-reset token, separate from the invite flow above so the
  // "forgot password" path can't accidentally re-activate a suspended
  // user or vice-versa.
  @Column({ type: 'varchar', length: 64, nullable: true })
  password_reset_token: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  password_reset_expires_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  last_login_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
