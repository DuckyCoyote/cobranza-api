import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Conversation } from './conversation.entity';
import type { ConversationChannel } from './conversation.entity';

export type MessageDirection = 'inbound' | 'outbound';
export type MessageMethod = 'regex' | 'ai';
export type ProviderStatus = 'simulated' | 'sent' | 'failed';

@Entity('whatsapp_messages')
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  @Column()
  conversation_id!: string;

  @ManyToOne(() => Conversation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation!: Conversation;

  @Column({ type: 'varchar', length: 10 })
  direction!: MessageDirection;

  @Column({ type: 'varchar', length: 20, default: 'whatsapp' })
  channel!: ConversationChannel;

  @Column({ type: 'text' })
  body!: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  intent!: string;

  @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true })
  confidence!: number;

  @Column({ type: 'varchar', length: 10, nullable: true })
  method!: MessageMethod;

  @Column({ default: false })
  has_attachment!: boolean;

  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  ocr_amount!: number;

  @Column({ type: 'date', nullable: true })
  ocr_date!: Date;

  @Column({ type: 'varchar', length: 100, nullable: true })
  ocr_reference!: string;

  @Column({ default: false })
  auto_generated!: boolean;

  // Resultado real del envío para canales con proveedor externo (SMS/Twilio).
  // null = no aplica (ej. mensajes de WhatsApp simulado o inbound).
  @Column({ type: 'varchar', length: 20, nullable: true })
  provider_status!: ProviderStatus | null;

  @Column({ type: 'text', nullable: true })
  provider_error!: string;

  @CreateDateColumn()
  created_at!: Date;
}
