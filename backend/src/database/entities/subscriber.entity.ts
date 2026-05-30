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
import { Plan } from './plan.entity';

@Entity('subscribers')
export class Subscriber {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 20, unique: true })
  @Index('idx_subscribers_phone', { unique: true })
  phone: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  business_name: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  owner_name: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  logo_url: string | null;

  @Column({ type: 'varchar', length: 5, default: 'pt-BR' })
  preferred_language: string;

  @Column({ type: 'varchar', length: 64, default: 'America/Sao_Paulo' })
  timezone: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  payment_methods: string | null;

  // Brazilian payment fields (Janete May 26). PIX is the canonical
  // pay-on-quote channel; CNPJ shows up on receipts and PDFs.
  @Column({ type: 'varchar', length: 255, nullable: true })
  pix_key: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  pix_key_type: 'cpf' | 'cnpj' | 'phone' | 'email' | 'random' | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  bank_name: string | null;

  @Column({ type: 'varchar', length: 18, nullable: true })
  cnpj: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  signature_role: string | null;

  // Brand color used in PDFs (Total Geral box + accent strokes) and
  // — eventually — dashboard accents. NULL means "use the legacy brand
  // orange" so PDFs for untouched accounts stay byte-identical to
  // pre-multi-color renders. Subscriber picks a color via Profile to
  // override.
  @Column({ type: 'varchar', length: 7, nullable: true })
  primary_color: string | null;

  @Column({ type: 'varchar', length: 20, default: 'onboarding' })
  status: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  password_hash: string | null;

  @ManyToOne(() => Plan, { nullable: true })
  @JoinColumn({ name: 'plan_id' })
  plan: Plan | null;

  @Column({ type: 'uuid', nullable: true })
  plan_id: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  onboarding_completed_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
