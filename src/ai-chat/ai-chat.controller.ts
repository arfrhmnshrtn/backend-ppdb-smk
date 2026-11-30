import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AiChatService } from './ai-chat.service';
import { SendMessageDto } from './dto/send-message.dto';
import {
  AiChatRateLimitGuard,
  AiChatRequest,
} from './guards/ai-chat-rate-limit.guard';

@Controller('ai-chat')
export class AiChatController {
  constructor(
    private readonly aiChatService: AiChatService,
    private readonly rateLimitGuard: AiChatRateLimitGuard,
  ) {}

  @Get('quota')
  async getQuota(@Req() req: AiChatRequest) {
    const quota = await this.rateLimitGuard.getQuotaStatus(req);
    return {
      success: true,
      data: quota,
    };
  }

  @Post('message')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AiChatRateLimitGuard)
  async sendMessage(
    @Body() dto: SendMessageDto,
    @Req() req: AiChatRequest,
  ) {
    return this.aiChatService.sendMessage(dto, req.aiChatQuota);
  }
}
