import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';

export interface AiChatQuotaInfo {
  limit: number;
  used: number;
  remaining: number;
  reset_date: string;
}

export interface AiChatRequest extends Request {
  aiChatIdentity?: string;
  aiChatQuota?: AiChatQuotaInfo;
}

interface DailyUsageRecord {
  dateKey: string;
  count: number;
}

/**
 * Guard pembatas laju request (rate limit 5 pesan / menit) dan kuota harian (default 20 pesan / hari, reset 00:00 WIB).
 * Catatan: Penyimpanan menggunakan Map in-memory, sehingga efektif untuk deployment single-instance.
 * Untuk deployment multi-instance/horizontal scaling, simpanan bucket sebaiknya dipindahkan ke Redis.
 */
@Injectable()
export class AiChatRateLimitGuard implements CanActivate {
  private readonly rateBuckets = new Map<string, number[]>();
  private readonly dailyUsage = new Map<string, DailyUsageRecord>();

  private readonly rateWindowMs = 60 * 1000; // 1 menit
  private readonly maxPerMinute = 5;

  constructor(private readonly jwtService: JwtService) {}

  private getDailyLimit(): number {
    const parsed = Number(process.env.AI_CHAT_DAILY_LIMIT);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 20;
  }

  private getJakartaDateKey(): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }

  private async resolveIdentity(request: Request): Promise<string> {
    const authHeader = request.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) {
        try {
          const payload = await this.jwtService.verifyAsync<{ sub?: number }>(
            token,
            {
              secret: process.env.JWT_SECRET || 'secretKey',
            },
          );
          if (payload?.sub) {
            return `user:${payload.sub}`;
          }
        } catch {
          // Token tidak valid -> fallback ke identitas IP
        }
      }
    }

    const forwarded = request.headers['x-forwarded-for'];
    const clientIp =
      (typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : request.ip) || 'unknown';

    return `ip:${clientIp}`;
  }

  async getQuotaStatus(request: Request): Promise<AiChatQuotaInfo> {
    const identity = await this.resolveIdentity(request);
    const todayKey = this.getJakartaDateKey();
    const dailyLimit = this.getDailyLimit();

    const record = this.dailyUsage.get(identity);
    const used = record && record.dateKey === todayKey ? record.count : 0;

    return {
      limit: dailyLimit,
      used,
      remaining: Math.max(0, dailyLimit - used),
      reset_date: todayKey,
    };
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AiChatRequest>();
    const identity = await this.resolveIdentity(request);
    const now = Date.now();
    const todayKey = this.getJakartaDateKey();
    const dailyLimit = this.getDailyLimit();

    // 1. Cek Rate Limiting (maksimal 5 pesan per 1 menit)
    const timestamps = (this.rateBuckets.get(identity) ?? []).filter(
      (ts) => now - ts < this.rateWindowMs,
    );

    if (timestamps.length >= this.maxPerMinute) {
      throw new HttpException(
        'Anda mengirim pesan terlalu cepat. Maksimal 5 pesan dalam 1 menit, silakan tunggu sebentar.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // 2. Cek Batas Harian (Asia/Jakarta)
    const existingDaily = this.dailyUsage.get(identity);
    const currentCount =
      existingDaily && existingDaily.dateKey === todayKey
        ? existingDaily.count
        : 0;

    if (currentCount >= dailyLimit) {
      throw new HttpException(
        'Maaf, kamu telah mencapai batas penggunaan AI Chat hari ini. Silakan mencoba kembali besok.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // 3. Catat penggunaan
    timestamps.push(now);
    this.rateBuckets.set(identity, timestamps);

    const updatedCount = currentCount + 1;
    this.dailyUsage.set(identity, {
      dateKey: todayKey,
      count: updatedCount,
    });

    request.aiChatIdentity = identity;
    request.aiChatQuota = {
      limit: dailyLimit,
      used: updatedCount,
      remaining: Math.max(0, dailyLimit - updatedCount),
      reset_date: todayKey,
    };

    return true;
  }

  clearAllForTesting(): void {
    this.rateBuckets.clear();
    this.dailyUsage.clear();
  }
}
