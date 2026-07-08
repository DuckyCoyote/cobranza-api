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
import { Loan } from '../loans/loan.entity';

// RN-050: subconjunto de métodos que se pueden registrar manualmente desde el
// historial del cliente. WHATSAPP_OCR y MERCADOPAGO_LINK quedan fuera porque
// son fuentes automáticas (OCR/webhook), no un registro manual.
export type PaymentMethod = 'cash' | 'transfer' | 'spei' | 'deposit' | 'card' | 'other';

@Entity('payments')
export class Payment {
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

  @Column()
  loan_id!: string;

  @ManyToOne(() => Loan, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'loan_id' })
  loan!: Loan;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: number;

  @Column({ type: 'varchar', length: 20, default: 'cash' })
  method!: PaymentMethod;

  @Column({ type: 'date' })
  paid_at!: Date;

  @Column({ type: 'text', nullable: true })
  notes!: string;

  // Comprobante adjunto (imagen o PDF), guardado en disco; solo se expone vía
  // el endpoint /payments/:id/receipt, nunca como ruta estática pública.
  @Column({ type: 'text', nullable: true })
  receipt_path!: string;

  @Column({ length: 255, nullable: true })
  receipt_name!: string;

  @Column({ length: 100, nullable: true })
  receipt_mime!: string;

  @CreateDateColumn()
  created_at!: Date;
}
