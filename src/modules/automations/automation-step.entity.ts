import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Automation } from './automation.entity';
import { MessageTemplate } from '../templates/message-template.entity';
import type { TemplateChannel } from '../templates/message-template.entity';

// Un paso = un bloque del flujo visual: espera N horas, luego envía la
// plantilla indicada por el canal indicado.
@Entity('automation_steps')
export class AutomationStep {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  @Column()
  automation_id!: string;

  @ManyToOne(() => Automation, (automation) => automation.steps, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'automation_id' })
  automation!: Automation;

  @Column({ type: 'int' })
  step_order!: number;

  @Column({ type: 'varchar', length: 20 })
  channel!: TemplateChannel;

  @Column({ nullable: true })
  template_id!: string;

  @ManyToOne(() => MessageTemplate, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'template_id' })
  template!: MessageTemplate;

  @Column({ type: 'int', default: 0 })
  wait_hours!: number;
}
