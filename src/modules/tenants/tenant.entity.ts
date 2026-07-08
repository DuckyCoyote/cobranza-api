import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';

export type TenantStatus = 'active' | 'suspended' | 'cancelled';

@Entity('tenants')
export class Tenant {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ length: 150 })
  company_name!: string;

  @Column({ length: 20, nullable: true })
  company_size!: string;

  @Column({ length: 100, nullable: true })
  location!: string;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status!: TenantStatus;

  @Column({ nullable: true })
  plan_id!: string;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  @Column({ nullable: true, type: 'timestamp' })
  deleted_at!: Date;
}
