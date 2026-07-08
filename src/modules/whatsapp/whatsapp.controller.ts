import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { WhatsappService } from './whatsapp.service';
import { InboundMessageDto } from './dto/inbound-message.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { StartConversationDto } from './dto/start-conversation.dto';
import { OcrResultDto } from './dto/ocr-result.dto';
import { JwtPayload } from '../auth/strategies/jwt.strategy';

interface AuthRequest extends Express.Request {
  user: JwtPayload & { id: string; tenantId: string };
}

@UseGuards(AuthGuard('jwt'))
@Controller('whatsapp')
export class WhatsappController {
  constructor(private readonly service: WhatsappService) {}

  @Get('conversations')
  listConversations(@Req() req: AuthRequest) {
    return this.service.listConversations(req.user.tenantId);
  }

  @Get('conversations/:id')
  getConversation(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.getConversation(id, req.user.tenantId);
  }

  // Botón "Nueva Conversación": el usuario elige cliente + canal (WhatsApp o SMS).
  @Post('conversations')
  @HttpCode(HttpStatus.CREATED)
  startConversation(@Req() req: AuthRequest, @Body() dto: StartConversationDto) {
    return this.service.startConversation(dto, req.user.tenantId);
  }

  @Post('conversations/:id/messages')
  @HttpCode(HttpStatus.CREATED)
  sendMessage(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.service.sendMessage(id, dto, req.user.tenantId);
  }

  // Simula el webhook entrante (WhatsApp/SMS/Email) mientras no exista una
  // integración real con un proveedor de mensajería.
  @Post('inbound')
  @HttpCode(HttpStatus.CREATED)
  receiveInbound(@Req() req: AuthRequest, @Body() dto: InboundMessageDto) {
    return this.service.receiveInbound(dto, req.user.tenantId);
  }

  @Patch('messages/:id/ocr')
  attachOcrResult(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() dto: OcrResultDto,
  ) {
    return this.service.attachOcrResult(id, dto, req.user.tenantId);
  }
}
