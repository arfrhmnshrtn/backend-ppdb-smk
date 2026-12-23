import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { UsersService } from './users.service';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { user_role } from '../../generated/prisma/client';
import {
  RequestPhoneChangeOtpDto,
  UpdateAdminPasswordDto,
  UpdateAdminProfileDto,
  VerifyPhoneChangeOtpDto,
} from './dto/update-admin-profile.dto';
import { OtpRateLimitGuard } from '../auth/guards/otp-rate-limit.guard';
import { AcademicYearGuard } from '../academic-years/guards/academic-year.guard';
import {
  AcademicYearAccess,
  AcademicYearContext,
  CurrentAcademicYear,
} from '../academic-years/decorators/academic-year-access.decorator';

interface AuthenticatedRequest extends Request {
  user: {
    sub: number;
    role: user_role;
  };
}

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('READ')
  findByJurusan(
    @CurrentAcademicYear() academicYear: AcademicYearContext,
    @Query('jurusan') jurusan?: string,
  ) {
    return this.usersService.findByJurusan(jurusan, academicYear.id);
  }

  @Get('registration-status')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles(user_role.USER)
  getRegistrationStatus(@Req() req: AuthenticatedRequest) {
    const userId = req.user.sub;
    return this.usersService.getRegistrationStatus(userId);
  }

  // ==================== ADMIN SELF-SERVICE PROFILE ====================

  @Get('admin/profile')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles(user_role.ADMIN)
  getAdminProfile(@Req() req: AuthenticatedRequest) {
    return this.usersService.getAdminProfile(req.user.sub);
  }

  @Patch('admin/profile')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles(user_role.ADMIN)
  updateAdminProfile(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateAdminProfileDto,
  ) {
    return this.usersService.updateAdminProfile(req.user.sub, dto);
  }

  @Post('admin/phone/request-otp')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, RolesGuard, OtpRateLimitGuard)
  @Roles(user_role.ADMIN)
  requestPhoneChangeOtp(
    @Req() req: AuthenticatedRequest,
    @Body() dto: RequestPhoneChangeOtpDto,
  ) {
    return this.usersService.requestPhoneChangeOtp(req.user.sub, dto);
  }

  @Post('admin/phone/verify-otp')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, RolesGuard, OtpRateLimitGuard)
  @Roles(user_role.ADMIN)
  verifyPhoneChangeOtp(
    @Req() req: AuthenticatedRequest,
    @Body() dto: VerifyPhoneChangeOtpDto,
  ) {
    return this.usersService.verifyPhoneChangeOtp(req.user.sub, dto);
  }

  @Patch('admin/password')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles(user_role.ADMIN)
  updateAdminPassword(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateAdminPasswordDto,
  ) {
    return this.usersService.updateAdminPassword(req.user.sub, dto);
  }
}
