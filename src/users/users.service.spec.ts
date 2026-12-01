import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { FonnteService } from '../auth/fonnte.service';
import { user_role } from '../../generated/prisma/client';

jest.mock('../lib/prisma.service', () => ({
  PrismaService: {},
}));

interface MockUser {
  id: number;
  name: string | null;
  username: string | null;
  no_hp: string;
  password: string;
  role: user_role;
  createdAt: Date;
}

interface MockPhoneOtp {
  id: string;
  id_user: number;
  new_phone: string;
  otp_hash: string;
  expires_at: Date;
  attempts: number;
  resend_available_at: Date;
  verified_at: Date | null;
}

describe('UsersService – Edit Data Diri Admin & OTP WhatsApp', () => {
  let service: UsersService;
  let fonnteService: FonnteService;

  const usersStore = new Map<number, MockUser>();
  const phoneOtpStore = new Map<number, MockPhoneOtp>();
  let lastSentOtp = '';
  let lastSentPhone = '';

  const mockPrisma = {
    user: {
      findUnique: jest.fn(
        async ({
          where,
          select,
        }: {
          where: { id: number };
          select?: Record<string, boolean>;
        }) => {
          const user = usersStore.get(where.id) ?? null;
          if (!user || !select) return user;
          const projected: Record<string, unknown> = {};
          for (const key of Object.keys(select)) {
            if (select[key]) {
              projected[key] = user[key as keyof MockUser];
            }
          }
          return projected;
        },
      ),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: {
            username?: string;
            no_hp?: { in: string[] };
            id?: { not: number };
          };
        }) => {
          for (const u of usersStore.values()) {
            if (where.id?.not !== undefined && u.id === where.id.not) continue;
            if (where.username && u.username === where.username) return u;
            if (where.no_hp?.in && where.no_hp.in.includes(u.no_hp)) return u;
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
          data: Partial<MockUser>;
        }) => {
          const existing = usersStore.get(where.id)!;
          const updated = { ...existing, ...data };
          usersStore.set(where.id, updated);
          return updated;
        },
      ),
    },
    phone_change_otps: {
      findUnique: jest.fn(
        async ({ where }: { where: { id_user: number } }) => {
          return phoneOtpStore.get(where.id_user) ?? null;
        },
      ),
      upsert: jest.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { id_user: number };
          create: Omit<MockPhoneOtp, 'id'>;
          update: Partial<MockPhoneOtp>;
        }) => {
          const existing = phoneOtpStore.get(where.id_user);
          const rec: MockPhoneOtp = existing
            ? { ...existing, ...update }
            : { id: `otp-${where.id_user}`, ...create };
          phoneOtpStore.set(where.id_user, rec);
          return rec;
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id_user: number };
          data: { attempts: { increment: number } };
        }) => {
          const existing = phoneOtpStore.get(where.id_user)!;
          const updated = {
            ...existing,
            attempts: existing.attempts + data.attempts.increment,
          };
          phoneOtpStore.set(where.id_user, updated);
          return updated;
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id_user: number; verified_at: null };
          data: { verified_at: Date };
        }) => {
          const existing = phoneOtpStore.get(where.id_user);
          if (!existing || existing.verified_at !== null) {
            return { count: 0 };
          }
          phoneOtpStore.set(where.id_user, {
            ...existing,
            verified_at: data.verified_at,
          });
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
    phoneOtpStore.clear();
    lastSentOtp = '';
    lastSentPhone = '';
    jest.clearAllMocks();

    const hashed = await bcrypt.hash('passwordLama123', 10);

    usersStore.set(1, {
      id: 1,
      name: 'Admin Pertama',
      username: 'admin1',
      no_hp: '6281234567890',
      password: hashed,
      role: user_role.ADMIN,
      createdAt: new Date(),
    });

    usersStore.set(2, {
      id: 2,
      name: 'Admin Kedua',
      username: 'admin2',
      no_hp: '6289876543210',
      password: hashed,
      role: user_role.ADMIN,
      createdAt: new Date(),
    });

    usersStore.set(3, {
      id: 3,
      name: 'Siswa Biasa',
      username: null,
      no_hp: '6285555555555',
      password: hashed,
      role: user_role.USER,
      createdAt: new Date(),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: FonnteService,
          useValue: {
            sendWhatsAppMessage: jest
              .fn()
              .mockImplementation(async (phone: string, message: string) => {
                lastSentPhone = phone;
                const match = message.match(/\*(\d{6})\*/);
                if (match) lastSentOtp = match[1];
                return { status: true, detail: 'ok' };
              }),
          },
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    fonnteService = module.get<FonnteService>(FonnteService);
    Object.defineProperty(service, 'prisma', { value: mockPrisma });
  });

  it('1 & 2 & 3 & 4. Admin dapat melihat dan mengubah nama & username, serta menolak username milik admin lain', async () => {
    const profile = await service.getAdminProfile(1);
    expect(profile.data.username).toBe('admin1');
    expect((profile.data as Record<string, unknown>).password).toBeUndefined();

    // Update nama & username (tetap pakai username sendiri juga tidak dianggap duplikat)
    const updated = await service.updateAdminProfile(1, {
      name: 'Admin Utama Baru',
      username: 'admin1_baru',
    });
    expect(updated.data.name).toBe('Admin Utama Baru');
    expect(updated.data.username).toBe('admin1_baru');

    // Mencoba memakai username milik admin 2 -> ditolak ConflictException
    await expect(
      service.updateAdminProfile(1, {
        name: 'Admin Utama Baru',
        username: 'admin2',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('5, 6, 7, 8, 9, 10. Alur OTP perubahan nomor HP: kirim OTP via Fonnte, tolak OTP salah/kedaluwarsa/bekas, simpan hanya setelah valid', async () => {
    // Request OTP untuk nomor baru
    const reqRes = await service.requestPhoneChangeOtp(1, {
      no_hp: '081122334455',
    });
    expect(reqRes.success).toBe(true);
    expect(lastSentPhone).toBe('6281122334455');
    expect(lastSentOtp).toMatch(/^\d{6}$/);
    expect(fonnteService.sendWhatsAppMessage).toHaveBeenCalledTimes(1);

    // Sebelum verifikasi, nomor HP di DB belum berubah
    expect(usersStore.get(1)?.no_hp).toBe('6281234567890');

    // OTP salah ditolak
    const wrongOtp = lastSentOtp === '000000' ? '999999' : '000000';
    await expect(
      service.verifyPhoneChangeOtp(1, {
        no_hp: '081122334455',
        otp: wrongOtp,
      }),
    ).rejects.toThrow(BadRequestException);

    // OTP benar berhasil & mengupdate no_hp
    const verifyRes = await service.verifyPhoneChangeOtp(1, {
      no_hp: '081122334455',
      otp: lastSentOtp,
    });
    expect(verifyRes.success).toBe(true);
    expect(usersStore.get(1)?.no_hp).toBe('6281122334455');

    // OTP yang sudah dipakai tidak bisa digunakan lagi
    await expect(
      service.verifyPhoneChangeOtp(1, {
        no_hp: '081122334455',
        otp: lastSentOtp,
      }),
    ).rejects.toThrow('Kode OTP sudah pernah digunakan');

    // Simulasikan OTP kedaluwarsa
    const rec = phoneOtpStore.get(1)!;
    phoneOtpStore.set(1, {
      ...rec,
      verified_at: null,
      expires_at: new Date(Date.now() - 1000),
    });
    await expect(
      service.verifyPhoneChangeOtp(1, {
        no_hp: '081122334455',
        otp: lastSentOtp,
      }),
    ).rejects.toThrow('Kode OTP sudah kedaluwarsa');
  });

  it('11, 12, 14, 15. Ganti password memverifikasi password lama, konfirmasi cocok, dan tidak mengubah jika tidak dipanggil', async () => {
    // Password lama salah -> ditolak
    await expect(
      service.updateAdminPassword(1, {
        oldPassword: 'passwordSalah',
        newPassword: 'passwordBaru123',
        confirmPassword: 'passwordBaru123',
      }),
    ).rejects.toThrow(BadRequestException);

    // Konfirmasi tidak cocok -> ditolak
    await expect(
      service.updateAdminPassword(1, {
        oldPassword: 'passwordLama123',
        newPassword: 'passwordBaru123',
        confirmPassword: 'bedaPassword123',
      }),
    ).rejects.toThrow(BadRequestException);

    // Berhasil ganti password
    const res = await service.updateAdminPassword(1, {
      oldPassword: 'passwordLama123',
      newPassword: 'passwordBaru123',
      confirmPassword: 'passwordBaru123',
    });
    expect(res.success).toBe(true);
    expect(
      await bcrypt.compare('passwordBaru123', usersStore.get(1)!.password),
    ).toBe(true);
  });

  it('16. Non-admin tidak bisa mengakses profil admin', async () => {
    await expect(service.getAdminProfile(3)).rejects.toThrow(NotFoundException);
  });
});
