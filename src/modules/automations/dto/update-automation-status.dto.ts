import { IsEnum } from 'class-validator';

export class UpdateAutomationStatusDto {
  @IsEnum(['draft', 'active', 'paused', 'finished'])
  status!: 'draft' | 'active' | 'paused' | 'finished';
}
