import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { PrismaService } from '../../lib/prisma.service';
import { user_role } from '../../../generated/prisma/client';
import {
  ACADEMIC_YEAR_ACCESS_KEY,
  AcademicYearAccessMode,
  AcademicYearContext,
} from '../decorators/academic-year-access.decorator';
import { AcademicYearsService } from '../academic-years.service';

interface RequestWithAcademicYear extends Request {
  user?: {
    sub: number;
    role: user_role;
    sid?: string;
  };
  academicYear?: AcademicYearContext;
}

@Injectable()
export class AcademicYearGuard implements CanActivate {
  private readonly prisma = PrismaService;

  constructor(
    private readonly reflector: Reflector,
    private readonly academicYearsService: AcademicYearsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<RequestWithAcademicYear>();

    const userPayload = request.user;
    if (!userPayload) {
      throw new UnauthorizedException('Akses ditolak!!');
    }

    if (userPayload.role !== user_role.ADMIN) {
      return true;
    }

    const adminUser = await this.prisma.user.findUnique({
      where: { id: userPayload.sub },
      select: {
        id: true,
        role: true,
        selected_academic_year_id: true,
        login_session_id: true,
        academic_year_selected_session_id: true,
      },
    });

    if (!adminUser || adminUser.role !== user_role.ADMIN) {
      throw new UnauthorizedException('Akses ditolak!!');
    }

    if (
      userPayload.sid &&
      adminUser.login_session_id &&
      adminUser.login_session_id !== userPayload.sid
    ) {
      throw new UnauthorizedException(
        'Sesi login telah berakhir karena login ulang. Silakan login kembali.',
      );
    }

    const expectedSessionId =
      userPayload.sid ?? adminUser.login_session_id ?? 'legacy';

    if (
      !adminUser.selected_academic_year_id ||
      !adminUser.academic_year_selected_session_id ||
      adminUser.academic_year_selected_session_id !== expectedSessionId
    ) {
      throw new ForbiddenException(
        'Silakan pilih tahun ajaran terlebih dahulu sebelum mengakses fitur PPDB',
      );
    }

    const rawHeader = request.headers['x-academic-year-id'];
    const headerValue = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    let targetYearId = adminUser.selected_academic_year_id;

    if (headerValue !== undefined && headerValue !== '') {
      const parsedHeaderId = Number(headerValue);
      if (!Number.isInteger(parsedHeaderId) || parsedHeaderId <= 0) {
        throw new BadRequestException('Header X-Academic-Year-Id tidak valid');
      }
      targetYearId = parsedHeaderId;
    }

    const [targetYear, activeYear] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: targetYearId } }),
      this.prisma.academicYear.findFirst({ where: { is_active: true } }),
    ]);

    if (!targetYear) {
      throw new NotFoundException('Tahun ajaran tidak ditemukan');
    }

    if (
      headerValue !== undefined &&
      headerValue !== '' &&
      targetYear.id !== adminUser.selected_academic_year_id
    ) {
      throw new ForbiddenException(
        'Header X-Academic-Year-Id tidak sesuai dengan tahun ajaran yang dipilih pada sesi ini',
      );
    }

    const yearContext = this.academicYearsService.buildAcademicYearContext(
      targetYear,
      activeYear,
    );

    const accessMode =
      this.reflector.getAllAndOverride<AcademicYearAccessMode>(
        ACADEMIC_YEAR_ACCESS_KEY,
        [context.getHandler(), context.getClass()],
      ) ?? 'READ';

    if (accessMode === 'WRITE' && !yearContext.can_write) {
      if (yearContext.is_locked) {
        throw new ForbiddenException(
          `Tahun ajaran ${yearContext.name} sedang terkunci. Perubahan data tidak diizinkan.`,
        );
      }
      if (yearContext.period_status === 'ARCHIVE') {
        throw new ForbiddenException(
          `Tahun ajaran ${yearContext.name} merupakan arsip dan bersifat read-only. Perubahan data tidak diizinkan.`,
        );
      }
      throw new ForbiddenException(
        `Tahun ajaran ${yearContext.name} belum aktif. Perubahan data tidak diizinkan.`,
      );
    }

    request.academicYear = yearContext;
    return true;
  }
}
