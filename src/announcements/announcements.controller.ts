import {
  Controller,
  Post,
  Patch,
  Delete,
  Get,
  Body,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AnnouncementsService } from './announcements.service';
import { ScheduleAnnouncementDto } from './dto/schedule-announcement.dto';
import { SetMajorQuotaDto } from './dto/set-major-quota.dto';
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

@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcementsService: AnnouncementsService) {}

  @Get('quotas')
  @UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('READ')
  async getMajorQuotas(@CurrentAcademicYear() academicYear: AcademicYearContext) {
    return this.announcementsService.getMajorQuotas(academicYear.id);
  }

  @Post('quotas')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('WRITE')
  async setMajorQuotaPost(
    @Body() dto: SetMajorQuotaDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.announcementsService.setMajorQuota(dto, academicYear.id);
  }

  @Patch('quotas')
  @UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('WRITE')
  async setMajorQuotaPatch(
    @Body() dto: SetMajorQuotaDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.announcementsService.setMajorQuota(dto, academicYear.id);
  }

  @Post('generate')
  @UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('WRITE')
  async generateAnnouncements(
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.announcementsService.generateAnnouncements(academicYear.id);
  }

  @Patch('schedule')
  @UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('WRITE')
  async schedulePublish(
    @Body() dto: ScheduleAnnouncementDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.announcementsService.schedulePublish(dto, academicYear.id);
  }

  @Get('schedule')
  @UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('READ')
  async getSchedulePublish(
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.announcementsService.getSchedulePublish(academicYear.id);
  }

  @Delete('schedule')
  @UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('WRITE')
  async deleteSchedulePublish(
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.announcementsService.deleteSchedulePublish(academicYear.id);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async getMyAnnouncement(@Request() req: { user: { sub: number } }) {
    const userId = req.user.sub;
    return this.announcementsService.getMyAnnouncement(userId);
  }
}
