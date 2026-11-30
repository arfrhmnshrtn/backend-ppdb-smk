import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../lib/prisma.service';
import { FonnteService } from './fonnte.service';
import {
  ForgotPasswordRequestDto,
  ForgotPasswordVerifyOtpDto,
  ResetPasswordDto,
} from './dto/forgot-password.dto';
import {
  getPhoneVariants,
  normalizePhoneNumber,
} from './helpers/phone.helper';

const RESET_OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 menit
const RESET_OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 detik
const RESET_OTP_MAX_ATTEMPTS = 3; // Maksimal 3 kali percobaan verifikasi
const RESET_OTP_WINDOW_MS = 15 * 60 * 1000; // Window 15 menit
const RESET_OTP_MAX_REQUESTS_IN_WINDOW = 3; // Maksimal 3 permintaan dalam 15 menit
const RESET_TOKEN_EXPIRY_MS = 5 * 60 * 1000; // Token reset berlaku 5 menit

const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'Jika akun ditemukan, kode OTP akan dikirimkan ke nomor WhatsApp yang terdaftar.';

@Injectable()
export class PasswordResetService {
  private readonly prisma = PrismaService;

  constructor(private readonly fonnteService: FonnteService) {}

  private generateSixDigitOtp(): string {
    return crypto.randomInt(0, 1000000).toString().padStart(6, '0');
  }

  private generateSecureResetToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  /**
   * Menyamarkan nomor WhatsApp untuk tampilan UI: contoh 081234561234 -> 08******1234
   */
  maskPhoneNumber(phone: string): string {
    const trimmed = phone.trim();
    const localFormat = trimmed.startsWith('62')
      ? `0${trimmed.slice(2)}`
      : trimmed;

    if (localFormat.length <= 6) {
      return `${localFormat.slice(0, 2)}****`;
    }

    const prefix = localFormat.slice(0, 2);
    const suffix = localFormat.slice(-4);
    const maskedMiddle = '*'.repeat(Math.max(4, localFormat.length - 6));
    return `${prefix}${maskedMiddle}${suffix}`;
  }

  /**
   * Mencari akun berdasarkan username (admin) atau no_hp (siswa/admin).
   */
  private async findUserByIdentifier(identifier: string) {
    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier) return null;

    // 1. Cek kecocokan username terlebih dahulu (Admin)
    const userByUsername = await this.prisma.user.findUnique({
      where: { username: cleanIdentifier },
    });
    if (userByUsername) {
      return userByUsername;
    }

    // 2. Cek kecocokan no_hp (Siswa maupun Admin)
    let phoneCandidates = [cleanIdentifier];
    try {
      const normalized = normalizePhoneNumber(cleanIdentifier);
      phoneCandidates = Array.from(
        new Set([cleanIdentifier, ...getPhoneVariants(normalized)]),
      );
    } catch {
      phoneCandidates = [cleanIdentifier];
    }

    return this.prisma.user.findFirst({
      where: {
        no_hp: { in: phoneCandidates },
      },
    });
  }

  async cleanupExpiredPasswordResets(): Promise<void> {
    const now = new Date();
    const expiredWindowThreshold = new Date(
      now.getTime() - RESET_OTP_WINDOW_MS,
    );

    await this.prisma.password_resets.deleteMany({
      where: {
        OR: [
          { token_used_at: { not: null } },
          {
            otp_expires_at: { lt: now },
            reset_token_expires_at: null,
            request_window_start: { lt: expiredWindowThreshold },
          },
          {
            reset_token_expires_at: { lt: now },
            request_window_start: { lt: expiredWindowThreshold },
          },
        ],
      },
    });
  }

  /**
   * Tahap 1 & 2: Meminta / Mengirim ulang OTP Lupa Password ke nomor WhatsApp terdaftar.
   * Respons selalu konsisten untuk mencegah account enumeration.
   */
  private async processOtpRequest(
    identifier: string,
    isResend: boolean,
  ): Promise<{ success: boolean; message: string }> {
    try {
      await this.cleanupExpiredPasswordResets();

      const user = await this.findUserByIdentifier(identifier);

      // Anti account enumeration: jika akun tidak ditemukan, kembalikan respons sukses generik
      if (!user) {
        return {
          success: true,
          message: GENERIC_FORGOT_PASSWORD_MESSAGE,
        };
      }

      const now = new Date();
      const latestReset = await this.prisma.password_resets.findFirst({
        where: { id_user: user.id },
        orderBy: { created_at: 'desc' },
      });

      // Cek cooldown kirim ulang 60 detik
      if (latestReset) {
        const elapsedSinceLastSend =
          now.getTime() - latestReset.last_sent_at.getTime();
        if (elapsedSinceLastSend < RESET_OTP_RESEND_COOLDOWN_MS) {
          const remainingSeconds = Math.ceil(
            (RESET_OTP_RESEND_COOLDOWN_MS - elapsedSinceLastSend) / 1000,
          );
          throw new HttpException(
            `Silakan tunggu ${remainingSeconds} detik sebelum meminta kode OTP baru.`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        // Cek batas maksimal 3 permintaan dalam 15 menit
        const elapsedWindow =
          now.getTime() - latestReset.request_window_start.getTime();
        if (
          elapsedWindow < RESET_OTP_WINDOW_MS &&
          latestReset.request_count >= RESET_OTP_MAX_REQUESTS_IN_WINDOW
        ) {
          throw new HttpException(
            'Terlalu banyak permintaan kode OTP. Maksimal 3 kali permintaan dalam 15 menit. Silakan coba lagi nanti.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }

      const otp = this.generateSixDigitOtp();
      const otpHash = await bcrypt.hash(otp, 10);
      const otpExpiresAt = new Date(now.getTime() + RESET_OTP_EXPIRY_MS);

      const isSameWindow =
        latestReset !== null &&
        now.getTime() - latestReset.request_window_start.getTime() <
          RESET_OTP_WINDOW_MS;

      const nextWindowStart = isSameWindow
        ? latestReset.request_window_start
        : now;
      const nextRequestCount = isSameWindow ? latestReset.request_count + 1 : 1;

      // Kirim OTP hanya ke nomor WhatsApp yang tersimpan di database akun tersebut
      await this.fonnteService.sendPasswordResetOtpMessage(user.no_hp, otp);

      // Batalkan OTP & token lama milik user ini lalu simpan OTP baru secara atomic
      await this.prisma.$transaction(async (tx) => {
        await tx.password_resets.deleteMany({
          where: { id_user: user.id },
        });

        await tx.password_resets.create({
          data: {
            id_user: user.id,
            otp_hash: otpHash,
            otp_expires_at: otpExpiresAt,
            attempts: 0,
            last_sent_at: now,
            request_window_start: nextWindowStart,
            request_count: nextRequestCount,
          },
        });
      });

      return {
        success: true,
        message: isResend
          ? 'Jika akun ditemukan, kode OTP baru telah dikirimkan ke nomor WhatsApp yang terdaftar.'
          : GENERIC_FORGOT_PASSWORD_MESSAGE,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new InternalServerErrorException(
        'Terjadi kesalahan pada server saat memproses permintaan lupa password.',
      );
    }
  }

  async requestForgotPassword(dto: ForgotPasswordRequestDto) {
    return this.processOtpRequest(dto.identifier, false);
  }

  async resendForgotPasswordOtp(dto: ForgotPasswordRequestDto) {
    return this.processOtpRequest(dto.identifier, true);
  }

  /**
   * Tahap 4 & 5: Verifikasi OTP 6 digit dan terbitkan resetToken sementara (sekali pakai, berlaku 5 menit).
   */
  async verifyForgotPasswordOtp(dto: ForgotPasswordVerifyOtpDto) {
    try {
      const user = await this.findUserByIdentifier(dto.identifier);

      if (!user) {
        throw new BadRequestException('Kode OTP yang kamu masukkan salah.');
      }

      const resetRecord = await this.prisma.password_resets.findFirst({
        where: { id_user: user.id },
        orderBy: { created_at: 'desc' },
      });

      if (!resetRecord) {
        throw new BadRequestException('Silakan minta kode OTP baru.');
      }

      if (resetRecord.otp_verified_at !== null) {
        throw new BadRequestException(
          'Kode OTP sudah pernah digunakan. Silakan minta kode OTP baru.',
        );
      }

      const now = new Date();
      if (resetRecord.otp_expires_at.getTime() <= now.getTime()) {
        throw new BadRequestException('Kode OTP sudah kedaluwarsa.');
      }

      if (resetRecord.attempts >= RESET_OTP_MAX_ATTEMPTS) {
        throw new BadRequestException(
          'Kesempatan verifikasi OTP telah habis. Silakan minta kode OTP baru.',
        );
      }

      const isOtpValid = await bcrypt.compare(dto.otp, resetRecord.otp_hash);

      if (!isOtpValid) {
        const updated = await this.prisma.password_resets.update({
          where: { id: resetRecord.id },
          data: { attempts: { increment: 1 } },
        });

        if (updated.attempts >= RESET_OTP_MAX_ATTEMPTS) {
          throw new BadRequestException(
            'Kesempatan verifikasi OTP telah habis. Silakan minta kode OTP baru.',
          );
        }

        throw new BadRequestException('Kode OTP yang kamu masukkan salah.');
      }

      // OTP valid -> generate resetToken kriptografis dan simpan hash-nya secara atomic (cegah race condition)
      const rawResetToken = this.generateSecureResetToken();
      const resetTokenHash = this.hashToken(rawResetToken);
      const resetTokenExpiresAt = new Date(
        now.getTime() + RESET_TOKEN_EXPIRY_MS,
      );

      const updateResult = await this.prisma.password_resets.updateMany({
        where: {
          id: resetRecord.id,
          otp_verified_at: null,
        },
        data: {
          otp_verified_at: now,
          reset_token_hash: resetTokenHash,
          reset_token_expires_at: resetTokenExpiresAt,
          token_used_at: null,
        },
      });

      if (updateResult.count === 0) {
        throw new BadRequestException(
          'Kode OTP sudah pernah digunakan. Silakan minta kode OTP baru.',
        );
      }

      return {
        success: true,
        message: 'OTP berhasil diverifikasi.',
        data: {
          resetToken: rawResetToken,
          expiresInSeconds: RESET_TOKEN_EXPIRY_MS / 1000,
        },
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new InternalServerErrorException(
        'Terjadi kesalahan saat memverifikasi kode OTP.',
      );
    }
  }

  /**
   * Tahap 6 & 7: Validasi resetToken & simpan password baru dengan bcrypt (salt rounds 10)
   * dalam satu Prisma Transaction agar token tidak bisa dipakai dua kali secara bersamaan.
   */
  async resetPassword(dto: ResetPasswordDto) {
    try {
      if (dto.newPassword !== dto.confirmPassword) {
        throw new BadRequestException('Konfirmasi password tidak cocok.');
      }

      const tokenHash = this.hashToken(dto.resetToken.trim());
      const now = new Date();

      const resetRecord = await this.prisma.password_resets.findUnique({
        where: { reset_token_hash: tokenHash },
      });

      if (!resetRecord || !resetRecord.otp_verified_at) {
        throw new BadRequestException(
          'Token reset password tidak valid. Silakan ulangi proses lupa password.',
        );
      }

      if (resetRecord.token_used_at !== null) {
        throw new BadRequestException(
          'Token reset password sudah digunakan. Silakan minta kode OTP baru.',
        );
      }

      if (
        !resetRecord.reset_token_expires_at ||
        resetRecord.reset_token_expires_at.getTime() <= now.getTime()
      ) {
        throw new BadRequestException(
          'Token reset password sudah kedaluwarsa. Silakan minta kode OTP baru.',
        );
      }

      const hashedPassword = await bcrypt.hash(dto.newPassword, 10);

      await this.prisma.$transaction(async (tx) => {
        // Atomic compare-and-set agar 2 request bersamaan tidak bisa menggunakan token yang sama
        const claimResult = await tx.password_resets.updateMany({
          where: {
            id: resetRecord.id,
            token_used_at: null,
            reset_token_expires_at: { gt: now },
          },
          data: {
            token_used_at: now,
          },
        });

        if (claimResult.count === 0) {
          throw new BadRequestException(
            'Token reset password sudah digunakan atau kedaluwarsa.',
          );
        }

        await tx.user.update({
          where: { id: resetRecord.id_user },
          data: { password: hashedPassword },
        });

        // Hapus seluruh record reset & OTP terkait akun ini setelah password berhasil diubah
        await tx.password_resets.deleteMany({
          where: { id_user: resetRecord.id_user },
        });
      });

      return {
        success: true,
        message: 'Password berhasil diperbarui.',
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new InternalServerErrorException(
        'Terjadi kesalahan saat memperbarui password.',
      );
    }
  }
}
