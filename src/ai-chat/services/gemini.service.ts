import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';

export interface GeminiConversationTurn {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

@Injectable()
export class GeminiService {
  private readonly timeoutMs = 20000;

  private getApiKey(): string {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      throw new InternalServerErrorException(
        'Konfigurasi AI belum tersedia. Silakan hubungi administrator.',
      );
    }
    return apiKey;
  }

  private getModelName(): string {
    return (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  }

  async generateReply(
    systemInstruction: string,
    contents: GeminiConversationTurn[],
  ): Promise<string> {
    const apiKey = this.getApiKey();
    const model = this.getModelName();

    const ai = new GoogleGenAI({ apiKey });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          temperature: 0.4,
          maxOutputTokens: 1024,
          abortSignal: controller.signal,
        },
      });

      const replyText = (response.text || '').trim();

      if (!replyText) {
        throw new BadGatewayException(
          'Maaf, AI tidak dapat menghasilkan jawaban saat ini. Silakan ulangi pertanyaan Anda.',
        );
      }

      return replyText;
    } catch (error) {
      if (
        error instanceof HttpException ||
        error instanceof BadGatewayException ||
        error instanceof InternalServerErrorException
      ) {
        throw error;
      }

      if (error instanceof Error && error.name === 'AbortError') {
        throw new ServiceUnavailableException(
          'Permintaan ke layanan AI membutuhkan waktu terlalu lama. Silakan coba lagi.',
        );
      }

      const status =
        typeof error === 'object' &&
        error !== null &&
        'status' in error &&
        typeof (error as { status: unknown }).status === 'number'
          ? (error as { status: number }).status
          : undefined;

      if (status === 429) {
        throw new HttpException(
          'Layanan AI sedang sibuk karena batas kuota API tercapai. Silakan coba beberapa saat lagi.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      if (status === 401 || status === 403) {
        throw new InternalServerErrorException(
          'Konfigurasi layanan AI tidak valid. Silakan hubungi administrator.',
        );
      }

      throw new BadGatewayException(
        'AI sedang mengalami gangguan sementara. Silakan coba kembali beberapa saat lagi.',
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
