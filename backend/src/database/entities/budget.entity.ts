import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Subscriber } from './subscriber.entity';

@Entity('budgets')
@Index('idx_budgets_subscriber_created', ['subscriber_id', 'created_at'])
export class Budget {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Subscriber)
  @JoinColumn({ name: 'subscriber_id' })
  subscriber: Subscriber;

  @Column({ type: 'uuid' })
  subscriber_id: string;

  // Soft link to the clients table (CRM). Nullable: legacy budgets and
  // AI-created budgets that didn't resolve a client keep using the
  // free-text client_name/client_phone/client_email fields below.
  @Column({ type: 'uuid', nullable: true })
  client_id: string | null;

  @Column({ type: 'varchar', length: 20, default: 'budget' })
  document_type: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  document_number: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  client_name: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  client_phone: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  client_email: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'jsonb', default: '[]' })
  items: Record<string, unknown>[];

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  total_amount: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  discount_amount: number | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  subtotal_amount: number | null;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status: string;

  // Work lifecycle for service orders (document_type='service_order'):
  // pending | in_progress | completed | cancelled. NULL for budgets.
  @Column({ type: 'varchar', length: 20, nullable: true })
  service_status: string | null;

  @Column({ type: 'date', nullable: true })
  scheduled_start: string | null;

  @Column({ type: 'date', nullable: true })
  scheduled_end: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  pdf_url: string | null;

  // Random token for the public share link (generated on first share).
  @Column({ type: 'varchar', length: 64, nullable: true })
  share_token: string | null;

  // Conversion lineage (orçamento ⇄ OS). Both sides are kept so the UI
  // can walk forward (budget → OS) and backward (OS → original budget)
  // without a separate join. `revision_count` increments each time the
  // document is estornado back to an editable orçamento, driving the
  // "-R1", "-R2"… suffix on document_number.
  @Column({ type: 'uuid', nullable: true })
  converted_from_budget_id: string | null;

  @Column({ type: 'uuid', nullable: true })
  converted_to_budget_id: string | null;

  @Column({ type: 'int', default: 0 })
  revision_count: number;

  @Column({ type: 'date', nullable: true })
  valid_until: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deleted_at: Date | null;
}
