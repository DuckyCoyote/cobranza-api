import { IsEnum, IsOptional, IsString } from 'class-validator';

export class UpdateStatusDto {
  @IsEnum(['pending', 'in_progress', 'resolved', 'escalated'])
  status!: 'pending' | 'in_progress' | 'resolved' | 'escalated';

  @IsOptional()
  @IsString()
  notes?: string;
}
