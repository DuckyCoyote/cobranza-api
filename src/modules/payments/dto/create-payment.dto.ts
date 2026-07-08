import { Type } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import type { PaymentMethod } from '../payment.entity';

export class CreatePaymentDto {
  @IsString()
  @IsNotEmpty()
  loanId!: string;

  // Llega como string cuando el request es multipart/form-data (adjunta comprobante).
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsString()
  @IsNotEmpty()
  paidAt!: string;

  @IsOptional()
  @IsEnum(['cash', 'transfer', 'spei', 'deposit', 'card', 'other'])
  method?: PaymentMethod;

  @IsOptional()
  @IsString()
  notes?: string;
}
