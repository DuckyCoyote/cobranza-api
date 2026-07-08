import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { MessageTemplate } from '../templates/message-template.entity';
import type { TemplateChannel } from '../templates/message-template.entity';

export type CampaignStatus = 'draft' | 'scheduled' | 'running' | 'paused' | 'completed' | 'cancelled';

@Entity('campaigns')
export class Campaign {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  @Column({ length: 150 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string;

  @Column({ type: 'varchar', length: 20 })
  channel!: TemplateChannel;

  @Column({ nullable: true })
  template_id!: string;

  @ManyToOne(() => MessageTemplate, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'template_id' })
  template!: MessageTemplate;

  // Copia editable del contenido para esta campaña (parte de la plantilla,
  // pero se puede ajustar sin afectar la plantilla original).
  @Column({ type: 'text' })
  body!: string;

  @Column({ length: 200, nullable: true })
  subject!: string;

  // ── Filtros de destinatarios ──────────────────────────────
  @Column({ type: 'simple-array', default: '' })
  filter_statuses!: string[];

  @Column({ type: 'int', nullable: true })
  filter_min_days_overdue!: number;

  @Column({ type: 'int', nullable: true })
  filter_max_days_overdue!: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  filter_min_debt!: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  filter_max_debt!: number;

  // ── Programación ──────────────────────────────────────────
  @Column({ type: 'timestamp', nullable: true })
  scheduled_at!: Date;

  @Column({ type: 'int', default: 8 })
  send_start_hour!: number;

  @Column({ type: 'int', default: 21 })
  send_end_hour!: number;

  @Column({ type: 'int', default: 20 })
  rate_limit_per_minute!: number;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status!: CampaignStatus;

  // ── Métricas ───────────────────────────────────────────────
  @Column({ default: 0 })
  stats_pending!: number;

  @Column({ default: 0 })
  stats_sent!: number;

  @Column({ default: 0 })
  stats_delivered!: number;

  @Column({ default: 0 })
  stats_replied!: number;

  @Column({ default: 0 })
  stats_failed!: number;

  @Column({ default: 0 })
  stats_cancelled!: number;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  @Column({ type: 'timestamp', nullable: true })
  started_at!: Date;

  @Column({ type: 'timestamp', nullable: true })
  completed_at!: Date;
}
