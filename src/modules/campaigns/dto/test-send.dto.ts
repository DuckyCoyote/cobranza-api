import { IsOptional, IsString } from 'class-validator';

export class TestSendDto {
  @IsOptional()
  @IsString()
  clientId?: string;
}
