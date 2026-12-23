import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../lib/prisma.service';
import { StatusDocument, user_role } from '../../generated/prisma/client';
import { FonnteService } from '../auth/fonnte.service';
import {
  getPhoneVariants,
  normalizePhoneNumber,
} from '../auth/helpers/phone.helper';
import {
  RequestPhoneChangeOtpDto,
  UpdateAdminPasswordDto,
  UpdateAdminProfileDto,
  VerifyPhoneChangeOtpDto,
} from './dto/update-admin-profile.dto';

const PHONE_OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 menit
const PHONE_OTP_COOLDOWN_MS = 60 * 1000; // 60 detik
const PHONE_OTP_MAX_ATTEMPTS = 5;

@Injectable()
export class UsersService {
  private readonly prisma = PrismaService;

  constructor(private readonly fonnteService: FonnteService) {}

  private generateSixDigitOtp(): string {
    return crypto.randomInt(0, 1000000).toString().padStart(6, '0');
  }

  async findByJurusan(jurusan?: string, academicYearId?: number) {
    try {
      const studentFilter = {
        ...(academicYearId ? { academic_year_id: academicYearId } : {}),
        ...(jurusan ? { jurusan: jurusan.toUpperCase() as never } : {}),
      };

      const users = await this.prisma.user.findMany({
        where: {
          role: 'USER',
          students: {
            is: studentFilter,
          },
        },
        include: {
          students: true,
        },
      });

      return {
        status: true,
        message: jurusan
          ? `Berhasil mengambil data siswa jurusan ${jurusan.toUpperCase()}`
          : 'Berhasil mengambil semua data siswa',
        metadata: {
          statusCode: HttpStatus.OK,
          length: users.length,
        },
        data: users.map((user) => ({
          idUser: user.id,
          no_daftar: user.students?.no_daftar || null,
          nama: user.students?.nama || user.name || null,
          jurusan: user.students?.jurusan || null,
          jurusan_pilihan_1:
            user.students?.jurusan_pilihan_1 || user.students?.jurusan || null,
          jurusan_pilihan_2: user.students?.jurusan_pilihan_2 || null,
          no_hp: user.students?.no_hp || user.no_hp || null,
          nisn: user.students?.nisn || null,
          asal_sekolah: user.students?.asal_sekolah || null,
          akreditasi_sekolah: user.students?.akreditasi_sekolah || null,
          alamat: user.students?.alamat || null,
          status_berkas: user.students?.verification_status || null,
        })),
      };
    } catch (error) {
      console.error('Error findByJurusan:', error);
      throw new InternalServerErrorException(
        'Terjadi kesalahan saat mengambil data user',
      );
    }
  }

  async getRegistrationStatus(userId: number) {
    try {
      const student = await this.prisma.students.findUnique({
        where: { id_user: userId },
        include: {
          documents: {
            include: { document_type: true },
          },
        },
      });

      if (!student) {
        throw new NotFoundException(
          'Data pendaftaran tidak ditemukan. Siswa belum mensubmit berkas.',
        );
      }

      const problemDocuments = student.documents
        .filter(
          (doc) =>
            doc.status === StatusDocument.REVISI ||
            doc.status === StatusDocument.REJECTED,
        )
        .map((doc) => ({
          id: doc.id,
          type: doc.document_type.name,
          status: doc.status,
          keterangan: doc.keterangan || 'Tidak ada keterangan',
          updated_at: doc.updated_at,
        }));

      return {
        success: true,
        message: 'Berhasil mengambil status pendaftaran',
        data: {
          verification_status: student.verification_status,
          documents_need_revision: problemDocuments,
        },
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      console.error('Error getRegistrationStatus:', error);
      throw new InternalServerErrorException(
        'Terjadi kesalahan saat mengambil status pendaftaran',
      );
    }
  }

  // ==================== MANAJEMEN PROFIL ADMIN (SELF-SERVICE) ====================

  /**
   * 1. Mengambil profil admin yang sedang login berdasarkan JWT sub.
   */
  async getAdminProfile(adminId: number) {
    const admin = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: {
        id: true,
        name: true,
        username: true,
        no_hp: true,
        role: true,
        createdAt: true,
      },
    });

    if (!admin || admin.role !== user_role.ADMIN) {
      throw new NotFoundException('Profil admin tidak ditemukan');
    }

    return {
      success: true,
      message: 'Berhasil mengambil profil admin',
      data: admin,
    };
  }

  /**
   * 2. Memperbarui nama lengkap dan username admin yang sedang login.
   */
  async updateAdminProfile(adminId: number, dto: UpdateAdminProfileDto) {
    const cleanName = dto.name.trim();
    const cleanUsername = dto.username.trim();

    if (!cleanName) {
      throw new BadRequestException('Nama lengkap tidak boleh kosong');
    }

    const admin = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: { id: true, role: true, username: true },
    });

    if (!admin || admin.role !== user_role.ADMIN) {
      throw new NotFoundException('Akun admin tidak ditemukan');
    }

    // Cek keunikan username hanya jika berubah atau berbeda dengan akun lain
    const duplicateUsername = await this.prisma.user.findFirst({
      where: {
        username: cleanUsername,
        id: { not: adminId },
      },
      select: { id: true },
    });

    if (duplicateUsername) {
      throw new ConflictException(
        'Username sudah digunakan oleh akun lain. Silakan pilih username lain.',
      );
    }

    const updated = await this.prisma.user.update({
      where: { id: adminId },
      data: {
        name: cleanName,
        username: cleanUsername,
      },
      select: {
        id: true,
        name: true,
        username: true,
        no_hp: true,
        role: true,
        createdAt: true,
      },
    });

    return {
      success: true,
      message: 'Data diri admin berhasil diperbarui',
      data: updated,
    };
  }

  /**
   * 3. Meminta OTP WhatsApp (6 digit) ke nomor HP baru untuk perubahan nomor HP admin.
   */
  async requestPhoneChangeOtp(adminId: number, dto: RequestPhoneChangeOtpDto) {
    const admin = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: { id: true, role: true, no_hp: true, name: true },
    });

    if (!admin || admin.role !== user_role.ADMIN) {
      throw new NotFoundException('Akun admin tidak ditemukan');
    }

    const normalizedNewPhone = normalizePhoneNumber(dto.no_hp);
    const currentVariants = getPhoneVariants(normalizePhoneNumber(admin.no_hp));

    if (currentVariants.includes(normalizedNewPhone)) {
      throw new BadRequestException(
        'Nomor HP baru sama dengan nomor HP Anda saat ini. Tidak perlu verifikasi ulang.',
      );
    }

    // Pastikan nomor HP baru belum digunakan akun lain
    const newPhoneVariants = getPhoneVariants(normalizedNewPhone);
    const existingPhoneUser = await this.prisma.user.findFirst({
      where: {
        no_hp: { in: newPhoneVariants },
        id: { not: adminId },
      },
      select: { id: true },
    });

    if (existingPhoneUser) {
      throw new ConflictException(
        'Nomor HP baru sudah terdaftar pada akun lain.',
      );
    }

    const now = new Date();
    const existingOtp = await this.prisma.phone_change_otps.findUnique({
      where: { id_user: adminId },
    });

    if (
      existingOtp &&
      existingOtp.verified_at === null &&
      existingOtp.resend_available_at.getTime() > now.getTime()
    ) {
      const remainingSeconds = Math.ceil(
        (existingOtp.resend_available_at.getTime() - now.getTime()) / 1000,
      );
      throw new HttpException(
        `Silakan tunggu ${remainingSeconds} detik sebelum meminta kode OTP baru.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const otp = this.generateSixDigitOtp();
    const otpHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(now.getTime() + PHONE_OTP_EXPIRY_MS);
    const resendAvailableAt = new Date(now.getTime() + PHONE_OTP_COOLDOWN_MS);

    const waMessage = [
      'PPDB SMKN 1 SIMPANG PEMATANG',
      '',
      `Halo *${admin.name || 'Admin'}*, kode OTP untuk verifikasi perubahan nomor WhatsApp akun Admin Anda adalah:`,
      '',
      `*${otp}*`,
      '',
      'Kode OTP berlaku selama *5 menit*. Jangan berikan kode ini kepada siapa pun.',
    ].join('\n');

    await this.fonnteService.sendWhatsAppMessage(normalizedNewPhone, waMessage);

    await this.prisma.phone_change_otps.upsert({
      where: { id_user: adminId },
      create: {
        id_user: adminId,
        new_phone: normalizedNewPhone,
        otp_hash: otpHash,
        expires_at: expiresAt,
        attempts: 0,
        resend_available_at: resendAvailableAt,
        verified_at: null,
      },
      update: {
        new_phone: normalizedNewPhone,
        otp_hash: otpHash,
        expires_at: expiresAt,
        attempts: 0,
        resend_available_at: resendAvailableAt,
        verified_at: null,
      },
    });

    return {
      success: true,
      message: 'Kode OTP verifikasi telah dikirim ke nomor WhatsApp baru Anda',
      data: {
        new_phone: normalizedNewPhone,
        expires_in: PHONE_OTP_EXPIRY_MS / 1000,
        resend_cooldown: PHONE_OTP_COOLDOWN_MS / 1000,
      },
    };
  }

  /**
   * 4. Verifikasi OTP 6 digit dan simpan nomor HP baru admin ke database secara atomic.
   */
  async verifyPhoneChangeOtp(adminId: number, dto: VerifyPhoneChangeOtpDto) {
    const normalizedPhone = normalizePhoneNumber(dto.no_hp);

    const otpRecord = await this.prisma.phone_change_otps.findUnique({
      where: { id_user: adminId },
    });

    if (!otpRecord || otpRecord.new_phone !== normalizedPhone) {
      throw new BadRequestException(
        'Permintaan perubahan nomor HP tidak ditemukan. Silakan minta kode OTP baru.',
      );
    }

    if (otpRecord.verified_at !== null) {
      throw new BadRequestException(
        'Kode OTP sudah pernah digunakan. Silakan minta kode OTP baru.',
      );
    }

    const now = new Date();
    if (otpRecord.expires_at.getTime() <= now.getTime()) {
      throw new BadRequestException(
        'Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode OTP.',
      );
    }

    if (otpRecord.attempts >= PHONE_OTP_MAX_ATTEMPTS) {
      throw new BadRequestException(
        'Batas maksimal percobaan OTP telah habis. Silakan kirim ulang kode OTP baru.',
      );
    }

    const isOtpValid = await bcrypt.compare(dto.otp, otpRecord.otp_hash);

    if (!isOtpValid) {
      const updatedOtp = await this.prisma.phone_change_otps.update({
        where: { id_user: adminId },
        data: { attempts: { increment: 1 } },
      });

      const remaining = PHONE_OTP_MAX_ATTEMPTS - updatedOtp.attempts;
      if (remaining <= 0) {
        throw new BadRequestException(
          'Kode OTP salah dan kesempatan verifikasi telah habis. Silakan kirim ulang kode OTP.',
        );
      }

      throw new BadRequestException(
        `Kode OTP yang Anda masukkan salah. Sisa percobaan: ${remaining} kali.`,
      );
    }

    const newPhoneVariants = getPhoneVariants(normalizedPhone);

    const updatedAdmin = await this.prisma.$transaction(async (tx) => {
      const duplicate = await tx.user.findFirst({
        where: {
          no_hp: { in: newPhoneVariants },
          id: { not: adminId },
        },
        select: { id: true },
      });

      if (duplicate) {
        throw new ConflictException(
          'Nomor HP baru sudah terdaftar pada akun lain.',
        );
      }

      const claimResult = await tx.phone_change_otps.updateMany({
        where: {
          id_user: adminId,
          verified_at: null,
        },
        data: {
          verified_at: now,
        },
      });

      if (claimResult.count === 0) {
        throw new BadRequestException(
          'Kode OTP sudah pernah digunakan. Silakan minta kode OTP baru.',
        );
      }

      return tx.user.update({
        where: { id: adminId },
        data: { no_hp: normalizedPhone },
        select: {
          id: true,
          name: true,
          username: true,
          no_hp: true,
          role: true,
          createdAt: true,
        },
      });
    });

    return {
      success: true,
      message: 'Nomor HP admin berhasil diverifikasi dan diperbarui',
      data: updatedAdmin,
    };
  }

  /**
   * 5. Memperbarui password admin setelah memverifikasi password lama dengan bcrypt.
   */
  async updateAdminPassword(adminId: number, dto: UpdateAdminPasswordDto) {
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException(
        'Konfirmasi password baru tidak sesuai dengan password baru.',
      );
    }

    const admin = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: { id: true, role: true, password: true },
    });

    if (!admin || admin.role !== user_role.ADMIN) {
      throw new NotFoundException('Akun admin tidak ditemukan');
    }

    const isOldPasswordValid = await bcrypt.compare(
      dto.oldPassword,
      admin.password,
    );

    if (!isOldPasswordValid) {
      throw new BadRequestException('Password lama yang Anda masukkan salah.');
    }

    const hashedNewPassword = await bcrypt.hash(dto.newPassword, 10);

    await this.prisma.user.update({
      where: { id: adminId },
      data: { password: hashedNewPassword },
    });

    return {
      success: true,
      message: 'Password admin berhasil diperbarui',
    };
  }
}
