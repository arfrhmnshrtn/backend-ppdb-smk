import { Controller, Get, UseGuards } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { user_role } from '../../generated/prisma/client';
import { AcademicYearGuard } from '../academic-years/guards/academic-year.guard';
import {
  AcademicYearAccess,
  AcademicYearContext,
  CurrentAcademicYear,
} from '../academic-years/decorators/academic-year-access.decorator';

@Controller('dashboard')
@UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
@Roles(user_role.ADMIN)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('summary')
  @AcademicYearAccess('READ')
  getSummary(@CurrentAcademicYear() academicYear: AcademicYearContext) {
    return this.dashboardService.getSummary(academicYear.id);
  }
}
