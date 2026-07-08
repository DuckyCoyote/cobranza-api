import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { AutomationStep } from './automation-step.entity';

export type AutomationStatus = 'draft' | 'active' | 'paused' | 'finished';

@Entity('automations')
export class Automation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  @Column({ length: 150 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status!: AutomationStatus;

  // ── Condiciones de entrada ──────────────────────────────
  @Column({ type: 'int', nullable: true })
  min_days_overdue!: number;

  @Column({ type: 'int', nullable: true })
  max_days_overdue!: number;

  @Column({ type: 'simple-array', default: '' })
  client_statuses!: string[];

  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  min_amount!: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  max_amount!: number;

  // ── Horarios y días permitidos ───────────────────────────
  @Column({ type: 'simple-array', default: 'mon,tue,wed,thu,fri,sat,sun' })
  allowed_days!: string[];

  @Column({ type: 'int', default: 8 })
  start_hour!: number;

  @Column({ type: 'int', default: 21 })
  end_hour!: number;

  // ── Frecuencia / espera entre mensajes ───────────────────
  @Column({ type: 'int', default: 24 })
  frequency_hours!: number;

  // ── Reglas de paro ───────────────────────────────────────
  @Column({ default: true })
  stop_on_payment!: boolean;

  @Column({ default: true })
  stop_on_agreement!: boolean;

  @Column({ default: false })
  stop_on_client_reply!: boolean;

  @Column({ default: true })
  stop_on_manual_action!: boolean;

  // ── Acciones posteriores ──────────────────────────────────
  @Column({ default: false })
  action_create_task!: boolean;

  @Column({ length: 150, nullable: true })
  action_assign_collector!: string;

  @Column({ length: 30, nullable: true })
  action_change_status!: string;

  @Column({ default: false })
  action_log_followup!: boolean;

  @OneToMany(() => AutomationStep, (step) => step.automation, { cascade: true })
  steps!: AutomationStep[];

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
