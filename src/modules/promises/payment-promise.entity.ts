import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Tenant } from '../tenants/tenant.entity';
import { Client } from '../clients/client.entity';
import { Conversation } from '../whatsapp/conversation.entity';

@Entity('payment_promises')
export class PaymentPromise {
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

  // Contexto opcional de dónde se originó la promesa (chat de WhatsApp/SMS).
  @Column({ nullable: true })
  conversation_id!: string;

  @ManyToOne(() => Conversation, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'conversation_id' })
  conversation!: Conversation;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  promised_amount!: number;

  @Column({ type: 'date' })
  promised_date!: Date;

  @Column({ default: false })
  fulfilled!: boolean;

  @Column({ type: 'timestamp', nullable: true })
  fulfilled_at!: Date;

  // RN-062: una promesa vencida sin cumplir escala la mora un nivel — pero solo
  // una vez. Este flag evita que el mismo incumplimiento se re-escale en cada
  // sincronización de cobranza.
  @Column({ default: false })
  escalation_applied!: boolean;

  @Column({ type: 'text', nullable: true })
  notes!: string;

  @CreateDateColumn()
  created_at!: Date;
}
