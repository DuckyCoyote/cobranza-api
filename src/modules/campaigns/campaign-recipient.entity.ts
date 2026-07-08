import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Campaign } from './campaign.entity';
import { Client } from '../clients/client.entity';

export type RecipientStatus = 'pending' | 'sent' | 'delivered' | 'replied' | 'failed' | 'cancelled';

@Entity('campaign_recipients')
export class CampaignRecipient {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  @Column()
  campaign_id!: string;

  @ManyToOne(() => Campaign, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'campaign_id' })
  campaign!: Campaign;

  @Column()
  client_id!: string;

  @ManyToOne(() => Client, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'client_id' })
  client!: Client;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status!: RecipientStatus;

  @Column({ type: 'text', nullable: true })
  error!: string;

  @Column({ type: 'timestamp', nullable: true })
  processed_at!: Date;

  @CreateDateColumn()
  created_at!: Date;
}
