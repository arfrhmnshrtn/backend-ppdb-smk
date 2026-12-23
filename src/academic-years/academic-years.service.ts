import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../lib/prisma.service';
import { AcademicYear } from '../../generated/prisma/client';
import { CreateAcademicYearDto } from './dto/create-academic-year.dto';
import { UpdateAcademicYearDto } from './dto/update-academic-year.dto';
import { SelectAcademicYearDto } from './dto/select-academic-year.dto';
import {
  AcademicYearContext,
  AcademicYearPeriodStatus,
} from './decorators/academic-year-access.decorator';

@Injectable()
export class AcademicYearsService {
  private readonly prisma = PrismaService;

  computePeriodStatus(
    year: AcademicYear,
    activeYear: AcademicYear | null,
  ): AcademicYearPeriodStatus {
    if (year.is_active) {
      return 'ACTIVE';
    }
    if (!activeYear) {
      return 'UPCOMING';
    }
    if (year.start_date.getTime() < activeYear.start_date.getTime()) {
      return 'ARCHIVE';
    }
    if (
      year.start_date.getTime() === activeYear.start_date.getTime() &&
      year.id < activeYear.id
    ) {
      return 'ARCHIVE';
    }
    return 'UPCOMING';
  }

  buildAcademicYearContext(
    year: AcademicYear,
    activeYear: AcademicYear | null,
  ): AcademicYearContext {
    const period_status = this.computePeriodStatus(year, activeYear);
    const can_read = true;
    const can_write = year.is_active && !year.is_locked;

    return {
      id: year.id,
      name: year.name,
      start_date: year.start_date,
      end_date: year.end_date,
      is_active: year.is_active,
      is_locked: year.is_locked,
      period_status,
      can_read,
      can_write,
    };
  }

  async getActiveAcademicYearOrThrow(): Promise<AcademicYear> {
    const active = await this.prisma.academicYear.findFirst({
      where: { is_active: true },
    });

    if (!active) {
      throw new BadRequestException(
        'Belum ada tahun ajaran aktif yang ditetapkan oleh admin',
      );
    }

    return active;
  }

  async findAll() {
    const [years, activeYear] = await Promise.all([
      this.prisma.academicYear.findMany({
        orderBy: [{ start_date: 'desc' }, { id: 'desc' }],
        include: {
          _count: {
            select: {
              students: true,
              majorQuotas: true,
              testSchedules: true,
            },
          },
        },
      }),
      this.prisma.academicYear.findFirst({ where: { is_active: true } }),
    ]);

    return {
      status: true,
      success: true,
      message: 'Berhasil mengambil daftar tahun ajaran',
      data: years.map((year) => ({
        ...this.buildAcademicYearContext(year, activeYear),
        created_at: year.created_at,
        updated_at: year.updated_at,
        counts: {
          students: year._count.students,
          major_quotas: year._count.majorQuotas,
          test_schedules: year._count.testSchedules,
        },
      })),
    };
  }

  async findActive() {
    const active = await this.prisma.academicYear.findFirst({
      where: { is_active: true },
    });

    if (!active) {
      throw new NotFoundException('Tidak ada tahun ajaran aktif saat ini');
    }

    return {
      status: true,
      success: true,
      message: 'Berhasil mengambil tahun ajaran aktif',
      data: this.buildAcademicYearContext(active, active),
    };
  }

  async findOne(id: number) {
    const [year, activeYear] = await Promise.all([
      this.prisma.academicYear.findUnique({
        where: { id },
        include: {
          _count: {
            select: {
              students: true,
              majorQuotas: true,
              testSchedules: true,
            },
          },
        },
      }),
      this.prisma.academicYear.findFirst({ where: { is_active: true } }),
    ]);

    if (!year) {
      throw new NotFoundException('Tahun ajaran tidak ditemukan');
    }

    return {
      status: true,
      success: true,
      message: 'Berhasil mengambil detail tahun ajaran',
      data: {
        ...this.buildAcademicYearContext(year, activeYear),
        created_at: year.created_at,
        updated_at: year.updated_at,
        counts: {
          students: year._count.students,
          major_quotas: year._count.majorQuotas,
          test_schedules: year._count.testSchedules,
        },
      },
    };
  }

  async create(dto: CreateAcademicYearDto) {
    const startDate = new Date(dto.start_date);
    const endDate = new Date(dto.end_date);

    if (endDate.getTime() <= startDate.getTime()) {
      throw new BadRequestException(
        'Tanggal selesai harus lebih besar dari tanggal mulai',
      );
    }

    const trimmedName = dto.name.trim();
    const existing = await this.prisma.academicYear.findUnique({
      where: { name: trimmedName },
    });

    if (existing) {
      throw new ConflictException(
        `Tahun ajaran ${trimmedName} sudah terdaftar`,
      );
    }

    const created = await this.prisma.academicYear.create({
      data: {
        name: trimmedName,
        start_date: startDate,
        end_date: endDate,
        is_active: false,
        is_locked: false,
      },
    });

    const activeYear = await this.prisma.academicYear.findFirst({
      where: { is_active: true },
    });

    return {
      status: true,
      success: true,
      message: `Tahun ajaran ${created.name} berhasil dibuat`,
      data: this.buildAcademicYearContext(created, activeYear),
    };
  }

  async update(id: number, dto: UpdateAcademicYearDto) {
    const existing = await this.prisma.academicYear.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Tahun ajaran tidak ditemukan');
    }

    if (existing.is_locked) {
      throw new ForbiddenException(
        'Tahun ajaran sedang terkunci. Buka kunci terlebih dahulu untuk mengubah informasi periode.',
      );
    }

    const trimmedName = dto.name?.trim();
    if (trimmedName && trimmedName !== existing.name) {
      const duplicate = await this.prisma.academicYear.findUnique({
        where: { name: trimmedName },
      });
      if (duplicate) {
        throw new ConflictException(
          `Tahun ajaran ${trimmedName} sudah terdaftar`,
        );
      }
    }

    const startDate = dto.start_date
      ? new Date(dto.start_date)
      : existing.start_date;
    const endDate = dto.end_date ? new Date(dto.end_date) : existing.end_date;

    if (endDate.getTime() <= startDate.getTime()) {
      throw new BadRequestException(
        'Tanggal selesai harus lebih besar dari tanggal mulai',
      );
    }

    const updated = await this.prisma.academicYear.update({
      where: { id },
      data: {
        name: trimmedName ?? existing.name,
        start_date: startDate,
        end_date: endDate,
      },
    });

    const activeYear = await this.prisma.academicYear.findFirst({
      where: { is_active: true },
    });

    return {
      status: true,
      success: true,
      message: `Tahun ajaran ${updated.name} berhasil diperbarui`,
      data: this.buildAcademicYearContext(updated, activeYear),
    };
  }

  async activate(id: number) {
    const target = await this.prisma.academicYear.findUnique({
      where: { id },
    });

    if (!target) {
      throw new NotFoundException('Tahun ajaran tidak ditemukan');
    }

    const activated = await this.prisma.$transaction(async (tx) => {
      await tx.academicYear.updateMany({
        where: { id: { not: id }, is_active: true },
        data: { is_active: false },
      });

      return tx.academicYear.update({
        where: { id },
        data: { is_active: true },
      });
    });

    return {
      status: true,
      success: true,
      message: `Tahun ajaran ${activated.name} berhasil diaktifkan`,
      data: this.buildAcademicYearContext(activated, activated),
    };
  }

  async lock(id: number) {
    const target = await this.prisma.academicYear.findUnique({
      where: { id },
    });

    if (!target) {
      throw new NotFoundException('Tahun ajaran tidak ditemukan');
    }

    const locked = await this.prisma.academicYear.update({
      where: { id },
      data: { is_locked: true },
    });

    const activeYear = await this.prisma.academicYear.findFirst({
      where: { is_active: true },
    });

    return {
      status: true,
      success: true,
      message: `Tahun ajaran ${locked.name} berhasil dikunci`,
      data: this.buildAcademicYearContext(locked, activeYear),
    };
  }

  async unlock(id: number) {
    const target = await this.prisma.academicYear.findUnique({
      where: { id },
    });

    if (!target) {
      throw new NotFoundException('Tahun ajaran tidak ditemukan');
    }

    const unlocked = await this.prisma.academicYear.update({
      where: { id },
      data: { is_locked: false },
    });

    const activeYear = await this.prisma.academicYear.findFirst({
      where: { is_active: true },
    });

    const context = this.buildAcademicYearContext(unlocked, activeYear);

    return {
      status: true,
      success: true,
      message:
        context.period_status === 'ARCHIVE'
          ? `Kunci tahun ajaran ${unlocked.name} dibuka. Catatan: periode arsip tetap bersifat read-only.`
          : `Kunci tahun ajaran ${unlocked.name} berhasil dibuka`,
      data: context,
    };
  }

  async selectForAdmin(
    userId: number,
    sessionId: string | undefined,
    dto: SelectAcademicYearDto,
  ) {
    const [adminUser, targetYear, activeYear] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, login_session_id: true },
      }),
      this.prisma.academicYear.findUnique({
        where: { id: dto.academic_year_id },
      }),
      this.prisma.academicYear.findFirst({ where: { is_active: true } }),
    ]);

    if (!adminUser) {
      throw new NotFoundException('Akun admin tidak ditemukan');
    }

    if (!targetYear) {
      throw new NotFoundException('Tahun ajaran tidak ditemukan');
    }

    const effectiveSessionId = sessionId ?? adminUser.login_session_id;

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        selected_academic_year_id: targetYear.id,
        academic_year_selected_session_id: effectiveSessionId ?? 'legacy',
      },
    });

    const context = this.buildAcademicYearContext(targetYear, activeYear);

    return {
      status: true,
      success: true,
      message: `Tahun ajaran ${targetYear.name} berhasil dipilih`,
      data: context,
    };
  }

  async getSelectedForAdmin(userId: number, sessionId: string | undefined) {
    const adminUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        selected_academic_year_id: true,
        login_session_id: true,
        academic_year_selected_session_id: true,
        selectedAcademicYear: true,
      },
    });

    if (!adminUser) {
      throw new NotFoundException('Akun admin tidak ditemukan');
    }

    const hasValidSessionSelection =
      Boolean(adminUser.selected_academic_year_id) &&
      Boolean(adminUser.selectedAcademicYear) &&
      Boolean(adminUser.academic_year_selected_session_id) &&
      adminUser.academic_year_selected_session_id ===
        (sessionId ?? adminUser.login_session_id ?? 'legacy');

    if (!hasValidSessionSelection || !adminUser.selectedAcademicYear) {
      return {
        status: true,
        success: true,
        message: 'Admin belum memilih tahun ajaran pada sesi login ini',
        data: {
          has_selected: false,
          academic_year: null,
        },
      };
    }

    const activeYear = await this.prisma.academicYear.findFirst({
      where: { is_active: true },
    });

    const context = this.buildAcademicYearContext(
      adminUser.selectedAcademicYear,
      activeYear,
    );

    return {
      status: true,
      success: true,
      message: 'Berhasil mengambil tahun ajaran yang dipilih',
      data: {
        has_selected: true,
        academic_year: context,
      },
    };
  }

  async getAccessStatus(
    userId: number,
    sessionId: string | undefined,
    headerAcademicYearId?: string,
  ) {
    const selectedResult = await this.getSelectedForAdmin(userId, sessionId);
    if (!selectedResult.data.has_selected || !selectedResult.data.academic_year) {
      return {
        status: true,
        success: true,
        message: 'Tahun ajaran belum dipilih untuk sesi login ini',
        data: {
          has_selected: false,
          can_read: false,
          can_write: false,
          period_status: null,
          academic_year: null,
        },
      };
    }

    const context = selectedResult.data.academic_year;

    if (headerAcademicYearId) {
      const parsedId = Number(headerAcademicYearId);
      if (!Number.isInteger(parsedId) || parsedId <= 0) {
        throw new BadRequestException('Header X-Academic-Year-Id tidak valid');
      }
      if (parsedId !== context.id) {
        throw new ForbiddenException(
          'Header X-Academic-Year-Id tidak sesuai dengan tahun ajaran yang dipilih pada sesi ini',
        );
      }
    }

    return {
      status: true,
      success: true,
      message: 'Status akses tahun ajaran berhasil diambil',
      data: {
        has_selected: true,
        can_read: context.can_read,
        can_write: context.can_write,
        period_status: context.period_status,
        academic_year: context,
      },
    };
  }
}
