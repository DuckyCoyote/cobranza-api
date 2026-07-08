import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { CollectionItem } from './collection-item.entity';

export type CollectionAction = 'contact' | 'status_change' | 'automated';
export type CollectionChannel = 'call' | 'whatsapp' | 'sms' | 'email' | 'system';

@Entity('collection_histories')
@Index('idx_collection_history_tenant_action_created', ['tenant_id', 'action', 'created_at'])
@Index('idx_collection_history_user_action_created', ['user_id', 'action', 'created_at'], {
  where: '"user_id" IS NOT NULL',
})
export class CollectionHistory {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  /**
   * Operador que originó la acción. Nullable para respetar el historial
   * previo a esta columna; el BroadcastThrottleGuard solo lee filas donde
   * NO es null (gracias al índice parcial).
   */
  @Column({ type: 'varchar', nullable: true })
  user_id!: string | null;

  @Column()
  item_id!: string;

  @ManyToOne(() => CollectionItem, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  item!: CollectionItem;

  @Column({ type: 'varchar', length: 20 })
  action!: CollectionAction;

  @Column({ type: 'varchar', length: 20, nullable: true })
  channel!: CollectionChannel;

  @Column({ type: 'varchar', length: 20, nullable: true })
  prev_status!: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  new_status!: string;

  @Column({ type: 'text', nullable: true })
  notes!: string;

  @CreateDateColumn()
  created_at!: Date;
}
