import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';

export type AcademicYearAccessMode = 'READ' | 'WRITE';
export type AcademicYearPeriodStatus = 'ACTIVE' | 'ARCHIVE' | 'UPCOMING';

export interface AcademicYearContext {
  id: number;
  name: string;
  start_date: Date;
  end_date: Date;
  is_active: boolean;
  is_locked: boolean;
  period_status: AcademicYearPeriodStatus;
  can_read: boolean;
  can_write: boolean;
}

export const ACADEMIC_YEAR_ACCESS_KEY = 'academicYearAccess';

export const AcademicYearAccess = (mode: AcademicYearAccessMode = 'READ') =>
  SetMetadata(ACADEMIC_YEAR_ACCESS_KEY, mode);

export const CurrentAcademicYear = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AcademicYearContext => {
    const request = ctx.switchToHttp().getRequest<{
      academicYear: AcademicYearContext;
    }>();
    return request.academicYear;
  },
);
