import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { AcademicYearsService } from './academic-years.service';
import { AcademicYearGuard } from './guards/academic-year.guard';
import {
  ACADEMIC_YEAR_ACCESS_KEY,
  AcademicYearAccessMode,
  AcademicYearContext,
} from './decorators/academic-year-access.decorator';
import { user_role } from '../../generated/prisma/client';

jest.mock('../lib/prisma.service', () => ({
  PrismaService: {},
}));

interface MockAcademicYear {
  id: number;
  name: string;
  start_date: Date;
  end_date: Date;
  is_active: boolean;
  is_locked: boolean;
  created_at: Date;
  updated_at: Date;
  _count?: {
    students: number;
    majorQuotas: number;
    testSchedules: number;
  };
}

interface MockAdminUser {
  id: number;
  role: user_role;
  selected_academic_year_id: number | null;
  login_session_id: string | null;
  academic_year_selected_session_id: string | null;
}

describe('Multi Academic Year (AcademicYearsService & AcademicYearGuard)', () => {
  let service: AcademicYearsService;
  let guard: AcademicYearGuard;

  let yearsStore: MockAcademicYear[] = [];
  let adminUserStore: MockAdminUser;

  const mockPrisma: Record<string, unknown> = {
    academicYear: {
      findMany: jest.fn(async () =>
        [...yearsStore].map((y) => ({
          ...y,
          _count: y._count ?? { students: 0, majorQuotas: 0, testSchedules: 0 },
        })),
      ),
      findFirst: jest.fn(async ({ where }: { where?: { is_active?: boolean } }) => {
        if (where?.is_active) {
          return yearsStore.find((y) => y.is_active) ?? null;
        }
        return yearsStore[0] ?? null;
      }),
      findUnique: jest.fn(
        async ({ where }: { where: { id?: number; name?: string } }) => {
          if (where.id !== undefined) {
            return yearsStore.find((y) => y.id === where.id) ?? null;
          }
          if (where.name !== undefined) {
            return yearsStore.find((y) => y.name === where.name) ?? null;
          }
          return null;
        },
      ),
      create: jest.fn(
        async ({
          data,
        }: {
          data: {
            name: string;
            start_date: Date;
            end_date: Date;
            is_active: boolean;
            is_locked: boolean;
          };
        }) => {
          const created: MockAcademicYear = {
            id: yearsStore.length + 1,
            name: data.name,
            start_date: data.start_date,
            end_date: data.end_date,
            is_active: data.is_active,
            is_locked: data.is_locked,
            created_at: new Date(),
            updated_at: new Date(),
          };
          yearsStore.push(created);
          return created;
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id?: { not: number }; is_active?: boolean };
          data: { is_active?: boolean };
        }) => {
          let count = 0;
          yearsStore = yearsStore.map((y) => {
            if (where.id?.not !== undefined && y.id === where.id.not) {
              return y;
            }
            if (where.is_active !== undefined && y.is_active !== where.is_active) {
              return y;
            }
            count += 1;
            return { ...y, ...data };
          });
          return { count };
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: number };
          data: Partial<MockAcademicYear>;
        }) => {
          const idx = yearsStore.findIndex((y) => y.id === where.id);
          yearsStore[idx] = { ...yearsStore[idx], ...data, updated_at: new Date() };
          return yearsStore[idx];
        },
      ),
    },
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: number } }) => {
        if (where.id !== adminUserStore.id) return null;
        return {
          ...adminUserStore,
          selectedAcademicYear:
            yearsStore.find(
              (y) => y.id === adminUserStore.selected_academic_year_id,
            ) ?? null,
        };
      }),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: number };
          data: Partial<MockAdminUser>;
        }) => {
          if (where.id === adminUserStore.id) {
            adminUserStore = { ...adminUserStore, ...data };
          }
          return adminUserStore;
        },
      ),
    },
    $transaction: jest.fn(async <T>(cb: (tx: unknown) => Promise<T>): Promise<T> =>
      cb(mockPrisma),
    ),
  };

  function createMockContext(options: {
    sid?: string;
    role?: user_role;
    headerYearId?: string;
    accessMode?: AcademicYearAccessMode;
  }): {
    context: ExecutionContext;
    request: {
      user: { sub: number; role: user_role; sid?: string };
      headers: Record<string, string>;
      academicYear?: AcademicYearContext;
    };
  } {
    const request: {
      user: { sub: number; role: user_role; sid?: string };
      headers: Record<string, string>;
      academicYear?: AcademicYearContext;
    } = {
      user: {
        sub: 1,
        role: options.role ?? user_role.ADMIN,
        sid: options.sid,
      },
      headers: options.headerYearId
        ? { 'x-academic-year-id': options.headerYearId }
        : {},
    };

    const handler = () => undefined;
    Reflect.defineMetadata(
      ACADEMIC_YEAR_ACCESS_KEY,
      options.accessMode ?? 'READ',
      handler,
    );

    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: () => handler,
      getClass: () => class DummyController {},
    } as unknown as ExecutionContext;

    return { context, request };
  }

  beforeEach(async () => {
    yearsStore = [
      {
        id: 1,
        name: '2026/2027',
        start_date: new Date('2026-01-01T00:00:00.000Z'),
        end_date: new Date('2026-12-31T23:59:59.000Z'),
        is_active: true,
        is_locked: false,
        created_at: new Date(),
        updated_at: new Date(),
        _count: { students: 12, majorQuotas: 5, testSchedules: 1 },
      },
    ];

    adminUserStore = {
      id: 1,
      role: user_role.ADMIN,
      selected_academic_year_id: null,
      login_session_id: 'session-1',
      academic_year_selected_session_id: null,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [AcademicYearsService, AcademicYearGuard, Reflector],
    }).compile();

    service = module.get<AcademicYearsService>(AcademicYearsService);
    guard = module.get<AcademicYearGuard>(AcademicYearGuard);

    Object.defineProperty(service, 'prisma', { value: mockPrisma });
    Object.defineProperty(guard, 'prisma', { value: mockPrisma });
  });

  it('1 & 2. Admin baru login belum memilih tahun ajaran -> ditolak HTTP 403 saat mengakses endpoint PPDB', async () => {
    const selected = await service.getSelectedForAdmin(1, 'session-1');
    expect(selected.data.has_selected).toBe(false);

    const { context } = createMockContext({
      sid: 'session-1',
      accessMode: 'READ',
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('3 & 4. Admin memilih 2026/2027 lalu dapat membaca dan menulis pada periode aktif & tidak terkunci', async () => {
    await service.selectForAdmin(1, 'session-1', { academic_year_id: 1 });

    const { context, request } = createMockContext({
      sid: 'session-1',
      headerYearId: '1',
      accessMode: 'WRITE',
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.academicYear?.id).toBe(1);
    expect(request.academicYear?.period_status).toBe('ACTIVE');
    expect(request.academicYear?.can_write).toBe(true);
  });

  it('5, 6, 7, 8, 9 & 16. Membuat & mengaktifkan 2027/2028 tidak menghapus data 2026/2027, dan periode arsip 2026/2027 bersifat read-only meski di-unlock', async () => {
    const created = await service.create({
      name: '2027/2028',
      start_date: '2027-01-01T00:00:00.000Z',
      end_date: '2027-12-31T23:59:59.000Z',
    });
    expect(created.data.is_active).toBe(false);
    expect(created.data.period_status).toBe('UPCOMING');

    // Sebelum diaktifkan, operasi WRITE pada 2027/2028 harus ditolak
    await service.selectForAdmin(1, 'session-1', { academic_year_id: 2 });
    const upcomingWrite = createMockContext({
      sid: 'session-1',
      headerYearId: '2',
      accessMode: 'WRITE',
    });
    await expect(guard.canActivate(upcomingWrite.context)).rejects.toThrow(
      ForbiddenException,
    );

    // Aktifkan 2027/2028 via transaksi -> 2026/2027 otomatis non-aktif tanpa hapus data
    const activated = await service.activate(2);
    expect(activated.data.is_active).toBe(true);
    expect(yearsStore[0].is_active).toBe(false);
    expect(yearsStore[0]._count?.students).toBe(12);

    // Pilih kembali arsip 2026/2027 -> READ boleh, WRITE ditolak
    await service.selectForAdmin(1, 'session-1', { academic_year_id: 1 });
    await service.unlock(1); // Sekalipun kunci dibuka, arsip tetap read-only

    const archiveRead = createMockContext({
      sid: 'session-1',
      headerYearId: '1',
      accessMode: 'READ',
    });
    await expect(guard.canActivate(archiveRead.context)).resolves.toBe(true);
    expect(archiveRead.request.academicYear?.period_status).toBe('ARCHIVE');
    expect(archiveRead.request.academicYear?.can_write).toBe(false);

    const archiveWrite = createMockContext({
      sid: 'session-1',
      headerYearId: '1',
      accessMode: 'WRITE',
    });
    await expect(guard.canActivate(archiveWrite.context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('11. Menolak header X-Academic-Year-Id tidak valid, tidak ditemukan, atau lintas tahun ajaran', async () => {
    await service.selectForAdmin(1, 'session-1', { academic_year_id: 1 });

    const invalidHeader = createMockContext({
      sid: 'session-1',
      headerYearId: 'abc',
      accessMode: 'READ',
    });
    await expect(guard.canActivate(invalidHeader.context)).rejects.toThrow(
      BadRequestException,
    );

    const notFoundHeader = createMockContext({
      sid: 'session-1',
      headerYearId: '999',
      accessMode: 'READ',
    });
    await expect(guard.canActivate(notFoundHeader.context)).rejects.toThrow(
      NotFoundException,
    );

    await service.create({
      name: '2027/2028',
      start_date: '2027-01-01T00:00:00.000Z',
      end_date: '2027-12-31T23:59:59.000Z',
    });
    const mismatchHeader = createMockContext({
      sid: 'session-1',
      headerYearId: '2',
      accessMode: 'READ',
    });
    await expect(guard.canActivate(mismatchHeader.context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('12. Tahun ajaran aktif yang terkunci mengizinkan GET dan menolak WRITE', async () => {
    await service.selectForAdmin(1, 'session-1', { academic_year_id: 1 });
    await service.lock(1);

    const lockedRead = createMockContext({
      sid: 'session-1',
      headerYearId: '1',
      accessMode: 'READ',
    });
    await expect(guard.canActivate(lockedRead.context)).resolves.toBe(true);
    expect(lockedRead.request.academicYear?.is_locked).toBe(true);
    expect(lockedRead.request.academicYear?.can_write).toBe(false);

    const lockedWrite = createMockContext({
      sid: 'session-1',
      headerYearId: '1',
      accessMode: 'WRITE',
    });
    await expect(guard.canActivate(lockedWrite.context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('13 & 14. Setelah login ulang, admin wajib memilih tahun ajaran kembali dan sesi lama ditolak', async () => {
    await service.selectForAdmin(1, 'session-1', { academic_year_id: 1 });

    // Simulasi login baru (auth.service.ts memperbarui login_session_id & mereset academic_year_selected_session_id)
    adminUserStore.login_session_id = 'session-2';
    adminUserStore.academic_year_selected_session_id = null;

    const oldTokenCtx = createMockContext({
      sid: 'session-1',
      headerYearId: '1',
      accessMode: 'READ',
    });
    await expect(guard.canActivate(oldTokenCtx.context)).rejects.toThrow(
      UnauthorizedException,
    );

    const newLoginWithoutSelectCtx = createMockContext({
      sid: 'session-2',
      headerYearId: '1',
      accessMode: 'READ',
    });
    await expect(
      guard.canActivate(newLoginWithoutSelectCtx.context),
    ).rejects.toThrow(ForbiddenException);
  });
});
