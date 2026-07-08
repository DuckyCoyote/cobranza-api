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

export type ClientStatus = 'active' | 'at-risk' | 'critical' | 'blocked';
export type ClientChannel = 'whatsapp' | 'sms' | 'email';

@Entity('clients')
export class Client {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant!: Tenant;

  @Column({ length: 100 })
  first_name!: string;

  @Column({ length: 100 })
  last_name!: string;

  @Column({ length: 255, nullable: true })
  email!: string;

  @Column({ length: 20, nullable: true })
  phone!: string;

  @Column({ length: 20, nullable: true })
  national_id!: string;

  @Column({ length: 500, nullable: true })
  address!: string;

  @Column({ length: 100, nullable: true })
  city!: string;

  @Column({ type: 'text', nullable: true })
  notes!: string;

  @Column({ type: 'numeric', precision: 5, scale: 2, default: 50 })
  risk_score!: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  current_debt!: number;

  @Column({ default: 0 })
  days_overdue!: number;

  @Column({ default: 0 })
  total_loans!: number;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status!: ClientStatus;

  @Column({ default: true })
  is_active!: boolean;

  // RN-085: canal de comunicación predeterminado del cliente para nuevas conversaciones.
  @Column({ type: 'varchar', length: 20, default: 'whatsapp' })
  default_channel!: ClientChannel;

  @Column({ type: 'timestamp', nullable: true })
  last_activity!: Date;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  @Column({ nullable: true, type: 'timestamp' })
  deleted_at!: Date;
}
