import { Module } from '@nestjs/common';
import { AiChatController } from './ai-chat.controller';
import { AiChatService } from './ai-chat.service';
import { GeminiService } from './services/gemini.service';
import { PpdbContextService } from './services/ppdb-context.service';
import { AiChatRateLimitGuard } from './guards/ai-chat-rate-limit.guard';

@Module({
  controllers: [AiChatController],
  providers: [
    AiChatService,
    GeminiService,
    PpdbContextService,
    AiChatRateLimitGuard,
  ],
  exports: [AiChatService],
})
export class AiChatModule {}
