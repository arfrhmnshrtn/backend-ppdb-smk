import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ValidationsService } from './validations.service';
import { ValidateDocumentDto } from './dto/validate-document.dto';
import { BulkValidateDocumentsDto } from './dto/bulk-validate-documents.dto';
import { QueryNotificationsDto } from './dto/query-notifications.dto';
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

@Controller('validations')
@UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
export class ValidationsController {
  constructor(private readonly validationsService: ValidationsService) {}

  /**
   * Endpoint Admin untuk memvalidasi satu dokumen
   */
  @Patch('documents/:id')
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('WRITE')
  async validateDocument(
    @Param('id') id: string,
    @Body() validateDocumentDto: ValidateDocumentDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.validationsService.validateDocument(
      id,
      validateDocumentDto,
      academicYear.id,
    );
  }

  /**
   * Endpoint Admin untuk memvalidasi banyak dokumen sekaligus (kolektif)
   */
  @Patch('students/:studentId/documents')
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('WRITE')
  async bulkValidateDocuments(
    @Param('studentId', ParseIntPipe) studentId: number,
    @Body() bulkValidateDto: BulkValidateDocumentsDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.validationsService.bulkValidateDocuments(
      studentId,
      bulkValidateDto,
      academicYear.id,
    );
  }

  /**
   * Endpoint Admin untuk melihat seluruh riwayat pengiriman notifikasi WhatsApp
   */
  @Get('notifications')
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('READ')
  async getNotifications(
    @Query() query: QueryNotificationsDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.validationsService.getNotifications(query, academicYear.id);
  }

  /**
   * Endpoint Admin untuk melihat riwayat pengiriman notifikasi WhatsApp per siswa
   */
  @Get('students/:studentId/notifications')
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('READ')
  async getStudentNotifications(
    @Param('studentId', ParseIntPipe) studentId: number,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.validationsService.getStudentNotifications(
      studentId,
      academicYear.id,
    );
  }

  /**
   * Endpoint Admin untuk mengirim ulang notifikasi WhatsApp yang gagal (POST / PATCH)
   */
  @Post('notifications/:id/retry')
  @HttpCode(HttpStatus.OK)
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('WRITE')
  async retryNotificationPost(
    @Param('id') id: string,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.validationsService.retryNotification(id, academicYear.id);
  }

  @Patch('notifications/:id/retry')
  @Roles(user_role.ADMIN)
  @AcademicYearAccess('WRITE')
  async retryNotificationPatch(
    @Param('id') id: string,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.validationsService.retryNotification(id, academicYear.id);
  }
}
