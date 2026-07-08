import { IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class OcrResultDto {
  @IsNumber()
  @Min(0)
  amount!: number;

  @IsString()
  @IsNotEmpty()
  date!: string;

  @IsOptional()
  @IsString()
  reference?: string;
}
