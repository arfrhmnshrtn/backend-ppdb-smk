import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  UseGuards,
  Query,
} from '@nestjs/common';
import { RaporScoresService } from './rapor-scores.service';
import { CreateRaporScoreDto } from './dto/create-rapor-score.dto';
import { UpdateRaporScoreDto } from './dto/update-rapor-score.dto';
import { QueryRaporStatusDto } from './dto/query-rapor-status.dto';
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

/**
 * Controller CRUD untuk RaporScore.
 * Seluruh endpoint hanya dapat diakses oleh ADMIN.
 */
@Controller('rapor-scores')
@UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
@Roles(user_role.ADMIN)
export class RaporScoresController {
  constructor(private readonly raporScoresService: RaporScoresService) {}

  /**
   * POST /rapor-scores
   * Membuat data rapor baru untuk seorang siswa.
   */
  @Post()
  @AcademicYearAccess('WRITE')
  create(
    @Body() createDto: CreateRaporScoreDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.raporScoresService.create(createDto, academicYear.id);
  }

  /**
   * GET /rapor-scores
   * Mengambil seluruh data rapor, di-sort berdasarkan nilai_akhir tertinggi.
   */
  @Get()
  @AcademicYearAccess('READ')
  findAll(@CurrentAcademicYear() academicYear: AcademicYearContext) {
    return this.raporScoresService.findAll(academicYear.id);
  }

  /**
   * GET /rapor-scores/students-status
   * Mengambil data siswa berdasarkan status input nilai rapor.
   */
  @Get('students-status')
  @AcademicYearAccess('READ')
  findStudentsByStatus(
    @Query() query: QueryRaporStatusDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.raporScoresService.findStudentsByStatus(query, academicYear.id);
  }

  /**
   * GET /rapor-scores/:id
   * Mengambil satu data rapor berdasarkan ID.
   */
  @Get(':id')
  @AcademicYearAccess('READ')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.raporScoresService.findOne(id, academicYear.id);
  }

  /**
   * PATCH /rapor-scores/:id
   * Memperbarui data rapor (partial update).
   * Secara otomatis menghitung ulang rata_rata dan nilai_akhir.
   */
  @Patch(':id')
  @AcademicYearAccess('WRITE')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateDto: UpdateRaporScoreDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.raporScoresService.update(id, updateDto, academicYear.id);
  }

  /**
   * DELETE /rapor-scores/:id
   * Menghapus data rapor berdasarkan ID.
   */
  @Delete(':id')
  @AcademicYearAccess('WRITE')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.raporScoresService.remove(id, academicYear.id);
  }
}
