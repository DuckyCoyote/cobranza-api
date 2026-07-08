import { IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreatePromiseDto {
  @IsString()
  @IsNotEmpty()
  clientId!: string;

  @IsOptional()
  @IsString()
  conversationId?: string;

  @IsNumber()
  @Min(1)
  promisedAmount!: number;

  @IsString()
  @IsNotEmpty()
  promisedDate!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
