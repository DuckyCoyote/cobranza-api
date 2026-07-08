import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateLoanDto {
  @IsString()
  @IsNotEmpty()
  clientId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  type?: string;

  @IsNumber()
  @Min(1)
  amount!: number;

  @IsOptional()
  @IsEnum(['global', 'particular'])
  interestScope?: 'global' | 'particular';

  @IsOptional()
  @IsEnum(['percentage', 'fixed'])
  interestType?: 'percentage' | 'fixed';

  @IsOptional()
  @IsNumber()
  @Min(0)
  interestValue?: number;

  @IsNumber()
  @Min(1)
  term!: number;

  @IsOptional()
  @IsEnum(['daily', 'weekly', 'biweekly', 'monthly'])
  paymentFrequency?: 'daily' | 'weekly' | 'biweekly' | 'monthly';

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  assignedTo?: string;

  @IsOptional()
  @IsBoolean()
  penaltyEnabled?: boolean;

  @IsOptional()
  @IsEnum(['global', 'particular'])
  penaltyScope?: 'global' | 'particular';

  @IsOptional()
  @IsEnum(['percentage', 'fixed'])
  penaltyType?: 'percentage' | 'fixed';

  @IsOptional()
  @IsNumber()
  @Min(0)
  penaltyValue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  penaltyGraceDays?: number;
}
