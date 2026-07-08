import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { JwtPayload } from '../auth/strategies/jwt.strategy';

interface AuthRequest extends Express.Request {
  user: JwtPayload & { id: string; tenantId: string };
}

const ALLOWED_RECEIPT_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

@UseGuards(AuthGuard('jwt'))
@Controller('payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query('clientId') clientId?: string, @Query('loanId') loanId?: string) {
    return this.service.list(req.user.tenantId, { clientId, loanId });
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('receipt', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!ALLOWED_RECEIPT_MIMES.includes(file.mimetype)) {
          cb(new BadRequestException('El comprobante debe ser una imagen (PNG/JPG/WEBP) o un PDF'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  create(@Req() req: AuthRequest, @Body() dto: CreatePaymentDto, @UploadedFile() file?: Express.Multer.File) {
    return this.service.create(dto, req.user.tenantId, file);
  }

  @Get(':id/receipt')
  async getReceipt(@Req() req: AuthRequest, @Param('id') id: string, @Res() res: Response) {
    const { stream, mime, filename } = await this.service.getReceipt(id, req.user.tenantId);
    res.set({ 'Content-Type': mime, 'Content-Disposition': `inline; filename="${filename}"` });
    stream.pipe(res);
  }
}
