import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

/**
 * Audit trail for budget / OS status & type transitions. One row per
 * action (`convert_to_os`, `revert_to_budget`, `status_change`,
 * `service_status_change`, `edit`). The history modal on the documents
 * page reads from here.
 */
@Entity('document_status_log')
@Index('idx_doc_status_log_budget', ['budget_id', 'created_at'])
@Index('idx_doc_status_log_subscriber', ['subscriber_id', 'created_at'])
export class DocumentStatusLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  subscriber_id: string;

  @Column({ type: 'uuid' })
  budget_id: string;

  @Column({ type: 'varchar', length: 32 })
  action: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  from_type: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  to_type: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  from_status: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  to_status: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  from_service_status: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  to_service_status: string | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
