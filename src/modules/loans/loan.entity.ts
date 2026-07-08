import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Tenant } from '../tenants/tenant.entity';
import { Client } from '../clients/client.entity';

export type LoanStatus = 'current' | 'late' | 'critical' | 'paid';
export type InterestScope = 'global' | 'particular';
export type InterestType = 'percentage' | 'fixed';
export type PaymentFrequency = 'daily' | 'weekly' | 'biweekly' | 'monthly';

@Entity('loans')
export class Loan {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant!: Tenant;

  @Column()
  client_id!: string;

  @ManyToOne(() => Client, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'client_id' })
  client!: Client;

  @Column({ length: 50, default: 'Personal' })
  type!: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: number;

  @Column({ type: 'varchar', length: 20, default: 'global' })
  interest_scope!: InterestScope;

  @Column({ type: 'varchar', length: 20, default: 'percentage' })
  interest_type!: InterestType;

  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  interest_value!: number;

  @Column({ default: 12 })
  term!: number;

  @Column({ type: 'varchar', length: 20, default: 'monthly' })
  payment_frequency!: PaymentFrequency;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  paid!: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  remaining!: number;

  @Column({ type: 'date', nullable: true })
  next_payment!: Date;

  @Column({ type: 'date', nullable: true })
  start_date!: Date;

  @Column({ type: 'varchar', length: 20, default: 'current' })
  status!: LoanStatus;

  @Column({ default: 0 })
  days_overdue!: number;

  @Column({ length: 255, nullable: true })
  assigned_to!: string;

  @Column({ default: false })
  penalty_enabled!: boolean;

  @Column({ type: 'varchar', length: 20, default: 'global' })
  penalty_scope!: InterestScope;

  @Column({ type: 'varchar', length: 20, default: 'fixed' })
  penalty_type!: InterestType;

  @Column({ type: 'numeric', precision: 10, scale: 4, default: 0 })
  penalty_value!: number;

  @Column({ default: 0 })
  penalty_grace_days!: number;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  @Column({ nullable: true, type: 'timestamp' })
  deleted_at!: Date;
}
