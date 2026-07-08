import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { Payment } from './payment.entity';
import { Loan } from '../loans/loan.entity';
import { Client } from '../clients/client.entity';
import { CreatePaymentDto } from './dto/create-payment.dto';

const UPLOADS_ROOT = path.join(process.cwd(), 'uploads', 'receipts');

const EXT_BY_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(Payment)
    private readonly repo: Repository<Payment>,
    @InjectRepository(Loan)
    private readonly loanRepo: Repository<Loan>,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
  ) {}

  // Se usa desde el historial del cliente (Mensajes, Clientes) y desde el
  // estado de cuenta de un préstamo específico (Préstamos).
  async list(tenantId: string, opts: { clientId?: string; loanId?: string }) {
    const payments = await this.repo.find({
      where: { tenant_id: tenantId, client_id: opts.clientId, loan_id: opts.loanId },
      relations: { loan: true },
      order: { paid_at: 'DESC', created_at: 'DESC' },
    });
    return payments.map((p) => this.toResponse(p));
  }

  async create(dto: CreatePaymentDto, tenantId: string, file?: Express.Multer.File) {
    const loan = await this.loanRepo.findOne({
      where: { id: dto.loanId, tenant_id: tenantId, deleted_at: IsNull() },
    });
    if (!loan) throw new NotFoundException('Préstamo no encontrado');

    // RN-051: un pago no puede exceder el saldo total del préstamo.
    if (dto.amount > Number(loan.remaining)) {
      throw new BadRequestException('El pago no puede exceder el saldo pendiente del préstamo');
    }

    loan.paid = Number(loan.paid) + dto.amount;
    loan.remaining = Math.max(0, Number(loan.remaining) - dto.amount);
    if (loan.remaining === 0) loan.status = 'paid';
    await this.loanRepo.save(loan);

    const client = await this.clientRepo.findOne({ where: { id: loan.client_id, tenant_id: tenantId } });
    if (client) {
      client.current_debt = Math.max(0, Number(client.current_debt) - dto.amount);
      client.last_activity = new Date();
      await this.clientRepo.save(client);
    }

    let payment = await this.repo.save(
      this.repo.create({
        tenant_id: tenantId,
        client_id: loan.client_id,
        loan_id: loan.id,
        amount: dto.amount,
        method: dto.method ?? 'cash',
        // 'YYYY-MM-DD' se interpreta como UTC en JS; sin anclar a medianoche
        // local, un huso horario detrás de UTC (p. ej. México, UTC-6) desplazaría
        // la fecha un día hacia atrás al guardarla.
        paid_at: new Date(`${dto.paidAt}T00:00:00`),
        notes: dto.notes,
      }),
    );
    payment.loan = loan;

    if (file) {
      const ext = EXT_BY_MIME[file.mimetype] ?? path.extname(file.originalname) ?? '';
      const destDir = path.join(UPLOADS_ROOT, tenantId);
      fs.mkdirSync(destDir, { recursive: true });
      const relativePath = path.join(tenantId, `${payment.id}${ext}`);
      fs.writeFileSync(path.join(UPLOADS_ROOT, tenantId, `${payment.id}${ext}`), file.buffer);
      payment.receipt_path = relativePath;
      payment.receipt_name = file.originalname;
      payment.receipt_mime = file.mimetype;
      payment = await this.repo.save(payment);
      payment.loan = loan;
    }

    return this.toResponse(payment);
  }

  async getReceipt(paymentId: string, tenantId: string) {
    const payment = await this.repo.findOne({ where: { id: paymentId, tenant_id: tenantId } });
    if (!payment || !payment.receipt_path) throw new NotFoundException('Comprobante no encontrado');

    const absolutePath = path.join(UPLOADS_ROOT, payment.receipt_path);
    if (!fs.existsSync(absolutePath)) throw new NotFoundException('Comprobante no encontrado');

    return {
      stream: fs.createReadStream(absolutePath),
      mime: payment.receipt_mime || 'application/octet-stream',
      filename: payment.receipt_name || 'comprobante',
    };
  }

  private toResponse(p: Payment) {
    return {
      id: p.id,
      clientId: p.client_id,
      loanId: p.loan_id,
      loanType: p.loan?.type ?? null,
      amount: Number(p.amount),
      method: p.method,
      paidAt: p.paid_at,
      notes: p.notes,
      hasReceipt: !!p.receipt_path,
      receiptName: p.receipt_name,
      createdAt: p.created_at,
    };
  }
}
