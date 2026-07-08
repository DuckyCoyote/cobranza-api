import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class TestSmsDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+?[\d\s\-().]{7,20}$/, { message: 'Número de teléfono inválido' })
  to!: string;
}
