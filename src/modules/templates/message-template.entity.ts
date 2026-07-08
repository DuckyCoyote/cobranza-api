import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type TemplateChannel = 'whatsapp' | 'sms' | 'email';
export type MoraRange = '1-7' | '8-30' | '31-60' | '61-90' | '90+';
export type LegalStatus = 'ok' | 'warning' | 'blocked';

@Entity('message_templates')
export class MessageTemplate {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  @Column({ length: 150 })
  name!: string;

  @Column({ type: 'varchar', length: 20 })
  channel!: TemplateChannel;

  @Column({ length: 200, nullable: true })
  subject!: string;

  @Column({ type: 'text' })
  body!: string;

  // Rangos de días de mora a los que aplica esta plantilla (ej. ['1-7','8-30']).
  @Column({ type: 'simple-array', default: '' })
  mora_ranges!: MoraRange[];

  @Column({ default: false })
  is_default!: boolean;

  @Column({ type: 'varchar', length: 20, nullable: true })
  legal_status!: LegalStatus | null;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  @Column({ nullable: true, type: 'timestamp' })
  deleted_at!: Date;
}
