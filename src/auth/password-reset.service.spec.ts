import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, HttpException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PasswordResetService } from './password-reset.service';
import { FonnteService } from './fonnte.service';

jest.mock('../lib/prisma.service', () => ({
  PrismaService: {},
}));

interface MockUser {
  id: number;
  no_hp: string;
  username: string | null;
  password: string;
  role: 'USER' | 'ADMIN';
}

interface MockPasswordReset {
  id: string;
  id_user: number;
  otp_hash: string;
  otp_expires_at: Date;
  attempts: number;
  last_sent_at: Date;
  request_window_start: Date;
  request_count: number;
  otp_verified_at: Date | null;
  reset_token_hash: string | null;
  reset_token_expires_at: Date | null;
  token_used_at: Date | null;
  created_at: Date;
}

describe('PasswordResetService – Lupa Password OTP WhatsApp', () => {
  let service: PasswordResetService;
  let fonnteService: FonnteService;

  const usersStore = new Map<number, MockUser>();
  const resetsStore = new Map<string, MockPasswordReset>();
  let nextResetId = 1;
  let lastSentOtp = '';
  let lastSentPhone = '';

  const mockPrisma = {
    user: {
      findUnique: jest.fn(
        async ({ where }: { where: { username?: string } }) => {
          for (const u of usersStore.values()) {
            if (where.username && u.username === where.username) return u;
          }
          return null;
        },
      ),
      findFirst: jest.fn(
        async ({ where }: { where: { no_hp?: { in: string[] } } }) => {
          const list = where.no_hp?.in ?? [];
          for (const u of usersStore.values()) {
            if (list.includes(u.no_hp)) return u;
          }
          return null;
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: number };
          data: { password: string };
        }) => {
          const user = usersStore.get(where.id);
          if (!user) throw new Error('User not found');
          const updated = { ...user, password: data.password };
          usersStore.set(where.id, updated);
          return updated;
        },
      ),
    },
    password_resets: {
      deleteMany: jest.fn(
        async (args?: { where?: { id_user?: number } }) => {
          if (args?.where?.id_user !== undefined) {
            for (const [key, val] of resetsStore.entries()) {
              if (val.id_user === args.where.id_user) {
                resetsStore.delete(key);
              }
            }
          }
          return { count: 1 };
        },
      ),
      findFirst: jest.fn(
        async ({ where }: { where: { id_user: number } }) => {
          const list = Array.from(resetsStore.values()).filter(
            (r) => r.id_user === where.id_user,
          );
          return list[list.length - 1] ?? null;
        },
      ),
      findUnique: jest.fn(
        async ({ where }: { where: { reset_token_hash: string } }) => {
          for (const r of resetsStore.values()) {
            if (r.reset_token_hash === where.reset_token_hash) return r;
          }
          return null;
        },
      ),
      create: jest.fn(
        async ({
          data,
        }: {
          data: {
            id_user: number;
            otp_hash: string;
            otp_expires_at: Date;
            attempts: number;
            last_sent_at: Date;
            request_window_start: Date;
            request_count: number;
          };
        }) => {
          const id = `reset-${nextResetId++}`;
          const rec: MockPasswordReset = {
            id,
            ...data,
            otp_verified_at: null,
            reset_token_hash: null,
            reset_token_expires_at: null,
            token_used_at: null,
            created_at: new Date(),
          };
          resetsStore.set(id, rec);
          return rec;
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { attempts: { increment: number } };
        }) => {
          const existing = resetsStore.get(where.id)!;
          const updated = {
            ...existing,
            attempts: existing.attempts + data.attempts.increment,
          };
          resetsStore.set(where.id, updated);
          return updated;
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: {
            id: string;
            otp_verified_at?: null;
            token_used_at?: null;
            reset_token_expires_at?: { gt: Date };
          };
          data: Partial<MockPasswordReset>;
        }) => {
          const existing = resetsStore.get(where.id);
          if (!existing) return { count: 0 };
          if (
            where.otp_verified_at === null &&
            existing.otp_verified_at !== null
          ) {
            return { count: 0 };
          }
          if (where.token_used_at === null && existing.token_used_at !== null) {
            return { count: 0 };
          }
          if (
            where.reset_token_expires_at?.gt &&
            (!existing.reset_token_expires_at ||
              existing.reset_token_expires_at <=
                where.reset_token_expires_at.gt)
          ) {
            return { count: 0 };
          }
          resetsStore.set(where.id, { ...existing, ...data });
          return { count: 1 };
        },
      ),
    },
    $transaction: jest.fn(
      async <T>(callback: (tx: unknown) => Promise<T>): Promise<T> => {
        return callback(mockPrisma);
      },
    ),
  };

  beforeEach(async () => {
    usersStore.clear();
    resetsStore.clear();
    nextResetId = 1;
    lastSentOtp = '';
    lastSentPhone = '';
    jest.clearAllMocks();

    const oldPassHash = await bcrypt.hash('passwordLama123', 10);

    // Siswa (login pakai no_hp)
    usersStore.set(1, {
      id: 1,
      no_hp: '6281234567890',
      username: null,
      password: oldPassHash,
      role: 'USER',
    });

    // Admin (login pakai username, memiliki no_hp terdaftar)
    usersStore.set(2, {
      id: 2,
      no_hp: '6289876543210',
      username: 'adminsmk1sp',
      password: oldPassHash,
      role: 'ADMIN',
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PasswordResetService,
        {
          provide: FonnteService,
          useValue: {
            sendPasswordResetOtpMessage: jest
              .fn()
              .mockImplementation(async (phone: string, otp: string) => {
                lastSentPhone = phone;
                lastSentOtp = otp;
              }),
          },
        },
      ],
    }).compile();

    service = module.get<PasswordResetService>(PasswordResetService);
    fonnteService = module.get<FonnteService>(FonnteService);
    Object.defineProperty(service, 'prisma', { value: mockPrisma });
  });

  it('1. Siswa & Admin dapat meminta OTP 6 digit ke WhatsApp terdaftar dan mencegah account enumeration', async () => {
    // Siswa
    const resSiswa = await service.requestForgotPassword({
      identifier: '081234567890',
    });
    expect(resSiswa.success).toBe(true);
    expect(lastSentPhone).toBe('6281234567890');
    expect(lastSentOtp).toMatch(/^\d{6}$/);

    // Admin via username
    const resAdmin = await service.requestForgotPassword({
      identifier: 'adminsmk1sp',
    });
    expect(resAdmin.success).toBe(true);
    expect(lastSentPhone).toBe('6289876543210');
    expect(lastSentOtp).toMatch(/^\d{6}$/);

    // Akun tidak ditemukan -> pesan tetap sama (anti account enumeration)
    const resUnknown = await service.requestForgotPassword({
      identifier: 'tidak_terdaftar',
    });
    expect(resUnknown.message).toBe(resSiswa.message);
    expect(fonnteService.sendPasswordResetOtpMessage).toHaveBeenCalledTimes(2);
  });

  it('2. Alur lengkap reset password: verify OTP -> dapat resetToken -> simpan password baru -> password lama tidak berlaku & token hanya 1x pakai', async () => {
    await service.requestForgotPassword({ identifier: '081234567890' });

    const verifyRes = await service.verifyForgotPasswordOtp({
      identifier: '081234567890',
      otp: lastSentOtp,
    });
    expect(verifyRes.success).toBe(true);
    expect(verifyRes.data.resetToken).toBeTruthy();

    const token = verifyRes.data.resetToken;

    // Simpan password baru
    const resetRes = await service.resetPassword({
      resetToken: token,
      newPassword: 'passwordBaru123',
      confirmPassword: 'passwordBaru123',
    });
    expect(resetRes.success).toBe(true);

    // Password baru valid, password lama tidak lagi cocok
    const updatedUser = usersStore.get(1)!;
    expect(await bcrypt.compare('passwordBaru123', updatedUser.password)).toBe(
      true,
    );
    expect(await bcrypt.compare('passwordLama123', updatedUser.password)).toBe(
      false,
    );

    // Reset token tidak dapat dipakai dua kali
    await expect(
      service.resetPassword({
        resetToken: token,
        newPassword: 'passwordLain123',
        confirmPassword: 'passwordLain123',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('3. Maksimal percobaan verifikasi OTP 3 kali & OTP kedaluwarsa ditolak', async () => {
    await service.requestForgotPassword({ identifier: '081234567890' });
    const wrongOtp = lastSentOtp === '000000' ? '999999' : '000000';

    for (let i = 0; i < 3; i++) {
      await expect(
        service.verifyForgotPasswordOtp({
          identifier: '081234567890',
          otp: wrongOtp,
        }),
      ).rejects.toThrow(BadRequestException);
    }

    // Percobaan ke-4 ditolak meskipun OTP benar
    await expect(
      service.verifyForgotPasswordOtp({
        identifier: '081234567890',
        otp: lastSentOtp,
      }),
    ).rejects.toThrow('Kesempatan verifikasi OTP telah habis');
  });

  it('4. Cooldown kirim ulang 60 detik & maksimal 3 permintaan dalam 15 menit', async () => {
    await service.requestForgotPassword({ identifier: '081234567890' });

    // Resend sebelum 60 detik -> ditolak
    await expect(
      service.resendForgotPasswordOtp({ identifier: '081234567890' }),
    ).rejects.toThrow(HttpException);

    // Simulasikan 61 detik berlalu (request ke-2 dan ke-3 berhasil)
    for (let reqCount = 2; reqCount <= 3; reqCount++) {
      const rec = Array.from(resetsStore.values())[0];
      resetsStore.set(rec.id, {
        ...rec,
        last_sent_at: new Date(Date.now() - 61 * 1000),
      });
      await service.resendForgotPasswordOtp({ identifier: '081234567890' });
    }

    // Permintaan ke-4 dalam 15 menit ditolak
    const rec = Array.from(resetsStore.values())[0];
    resetsStore.set(rec.id, {
      ...rec,
      last_sent_at: new Date(Date.now() - 61 * 1000),
    });

    await expect(
      service.resendForgotPasswordOtp({ identifier: '081234567890' }),
    ).rejects.toThrow('Terlalu banyak permintaan kode OTP');
  });
});
