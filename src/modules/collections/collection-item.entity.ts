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
import { Loan } from '../loans/loan.entity';

export type CollectionPriority = 'preventive' | 'early' | 'medium' | 'critical';
export type CollectionStatus = 'pending' | 'in_progress' | 'resolved' | 'escalated';

@Entity('collection_items')
export class CollectionItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant!: Tenant;

  @Column()
  loan_id!: string;

  @ManyToOne(() => Loan, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'loan_id' })
  loan!: Loan;

  @Column({ type: 'varchar', length: 20, default: 'preventive' })
  priority!: CollectionPriority;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status!: CollectionStatus;

  @Column({ length: 255, nullable: true })
  assigned_to!: string;

  @Column({ type: 'timestamp', nullable: true })
  last_contact_at!: Date;

  @Column({ default: 0 })
  attempts!: number;

  @Column({ length: 255, nullable: true })
  next_action!: string;

  @Column({ type: 'text', nullable: true })
  notes!: string;

  @Column({ type: 'timestamp', nullable: true })
  resolved_at!: Date;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
