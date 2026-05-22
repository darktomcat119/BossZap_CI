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
import { Budget } from './budget.entity';

export type BudgetPaymentStatus =
  | 'pending'
  | 'paid'
  | 'expired'
  | 'cancelled';

@Entity('budget_payments')
@Index('idx_budget_payments_budget', ['budget_id'])
@Index('idx_budget_payments_subscriber', ['subscriber_id'])
export class BudgetPayment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Subscriber)
  @JoinColumn({ name: 'subscriber_id' })
  subscriber: Subscriber;

  @Column({ type: 'uuid' })
  subscriber_id: string;

  @ManyToOne(() => Budget)
  @JoinColumn({ name: 'budget_id' })
  budget: Budget;

  @Column({ type: 'uuid' })
  budget_id: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: number;

  // Which provider issued the charge ('mock' until a real one is wired).
  @Column({ type: 'varchar', length: 30, default: 'mock' })
  gateway: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  gateway_charge_id: string | null;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: string;

  // EMV "Pix copia e cola" BR Code string.
  @Column({ type: 'text', nullable: true })
  copia_e_cola: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  qr_url: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  expires_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  paid_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
