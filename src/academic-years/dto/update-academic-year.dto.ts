import {
  IsDateString,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export class UpdateAcademicYearDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}\/\d{4}$/, {
    message: 'Format nama tahun ajaran harus YYYY/YYYY, contoh: 2026/2027',
  })
  name?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Format start_date harus tanggal ISO yang valid' })
  start_date?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Format end_date harus tanggal ISO yang valid' })
  end_date?: string;
}
