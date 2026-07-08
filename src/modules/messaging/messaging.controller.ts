import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { MessagingService } from './messaging.service';
import { ImproveMessageDto } from './dto/improve-message.dto';
import { LegalReviewDto } from './dto/legal-review.dto';

@UseGuards(AuthGuard('jwt'))
@Controller('messaging')
export class MessagingController {
  constructor(private readonly service: MessagingService) {}

  @Post('ai/improve')
  @HttpCode(HttpStatus.OK)
  improve(@Body() dto: ImproveMessageDto) {
    return this.service.improveMessage(dto);
  }

  @Post('ai/legal-review')
  @HttpCode(HttpStatus.OK)
  legalReview(@Body() dto: LegalReviewDto) {
    return this.service.legalReview(dto);
  }
}
