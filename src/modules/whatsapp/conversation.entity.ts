import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Tenant } from '../tenants/tenant.entity';
import { Client } from '../clients/client.entity';

export type ConversationChannel = 'whatsapp' | 'sms' | 'email';
export type ConversationStatus = 'unread' | 'read' | 'replied';

// RN: el historial se presenta como una única conversación por cliente y por canal.
@Entity('whatsapp_conversations')
@Unique(['tenant_id', 'client_id', 'channel'])
export class Conversation {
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

  @Column({ type: 'varchar', length: 20, default: 'whatsapp' })
  channel!: ConversationChannel;

  @Column({ type: 'varchar', length: 20, default: 'unread' })
  status!: ConversationStatus;

  @Column({ type: 'timestamp', nullable: true })
  last_message_at!: Date;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
