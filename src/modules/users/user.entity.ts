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

export type UserRole = 'super_admin' | 'tenant_admin' | 'agent' | 'supervisor';

@Entity('users')
export class User {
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

  @Column({ unique: true, length: 255 })
  email!: string;

  @Column({ length: 20, nullable: true })
  phone!: string;

  @Column({ select: false })
  password_hash!: string;

  @Column({ type: 'varchar', length: 20, default: 'agent' })
  role!: UserRole;

  @Column({ default: true })
  is_active!: boolean;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  @Column({ nullable: true, type: 'timestamp' })
  deleted_at!: Date;
}
