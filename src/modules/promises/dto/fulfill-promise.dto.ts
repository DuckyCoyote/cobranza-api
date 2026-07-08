import { IsOptional, IsString } from 'class-validator';

export class FulfillPromiseDto {
  @IsOptional()
  @IsString()
  notes?: string;
}
