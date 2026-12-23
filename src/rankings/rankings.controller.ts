import {
  Controller,
  Post,
  Get,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { RankingsService } from './rankings.service';
import { QueryRankingDto } from './dto/query-ranking.dto';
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

@Controller('rankings')
@UseGuards(AuthGuard, RolesGuard, AcademicYearGuard)
@Roles(user_role.ADMIN)
export class RankingsController {
  constructor(private readonly rankingsService: RankingsService) {}

  @Post('generate')
  @HttpCode(HttpStatus.OK)
  @AcademicYearAccess('WRITE')
  async generateRanking(
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.rankingsService.generateRanking(academicYear.id);
  }

  @Post('seleksi')
  @HttpCode(HttpStatus.OK)
  @AcademicYearAccess('WRITE')
  async runSelectionProcess(
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.rankingsService.runSelectionProcess(academicYear.id);
  }

  @Get('seleksi')
  @AcademicYearAccess('READ')
  async getSelectionResults(
    @Query() query: QueryRankingDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.rankingsService.getSelectionResults(query, academicYear.id);
  }

  @Get()
  @AcademicYearAccess('READ')
  async getRankings(
    @Query() query: QueryRankingDto,
    @CurrentAcademicYear() academicYear: AcademicYearContext,
  ) {
    return this.rankingsService.getRankings(query, academicYear.id);
  }
}
