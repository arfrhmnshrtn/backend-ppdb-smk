import { Global, Module } from '@nestjs/common';
import { AcademicYearsController } from './academic-years.controller';
import { AcademicYearsService } from './academic-years.service';
import { AcademicYearGuard } from './guards/academic-year.guard';

@Global()
@Module({
  controllers: [AcademicYearsController],
  providers: [AcademicYearsService, AcademicYearGuard],
  exports: [AcademicYearsService, AcademicYearGuard],
})
export class AcademicYearsModule {}
