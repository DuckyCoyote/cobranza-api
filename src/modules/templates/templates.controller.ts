import {
  Body,
  Controller,
  Delete,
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
import { TemplatesService } from './templates.service';
import { CreateTemplateDto } from './dto/create-template.dto';
import { JwtPayload } from '../auth/strategies/jwt.strategy';

interface AuthRequest extends Express.Request {
  user: JwtPayload & { id: string; tenantId: string };
}

@UseGuards(AuthGuard('jwt'))
@Controller('templates')
export class TemplatesController {
  constructor(private readonly service: TemplatesService) {}

  @Get()
  findAll(@Req() req: AuthRequest) {
    return this.service.findAll(req.user.tenantId);
  }

  @Get(':id')
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.findOne(id, req.user.tenantId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreateTemplateDto) {
    return this.service.create(dto, req.user.tenantId);
  }

  @Patch(':id')
  update(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: Partial<CreateTemplateDto>) {
    return this.service.update(id, dto, req.user.tenantId);
  }

  @Post(':id/duplicate')
  @HttpCode(HttpStatus.CREATED)
  duplicate(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.duplicate(id, req.user.tenantId);
  }

  @Patch(':id/legal-status')
  async setLegalStatus(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body('status') status: 'ok' | 'warning' | 'blocked',
  ) {
    await this.service.setLegalStatus(id, req.user.tenantId, status);
    return this.service.findOne(id, req.user.tenantId);
  }

  @Delete(':id')
  remove(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.remove(id, req.user.tenantId);
  }
}
