import { IsDateString, IsNotEmpty, IsString, Matches } from 'class-validator';

export class CreateAcademicYearDto {
  @IsString()
  @IsNotEmpty({ message: 'Nama tahun ajaran wajib diisi' })
  @Matches(/^\d{4}\/\d{4}$/, {
    message: 'Format nama tahun ajaran harus YYYY/YYYY, contoh: 2026/2027',
  })
  name!: string;

  @IsDateString({}, { message: 'Format start_date harus tanggal ISO yang valid' })
  @IsNotEmpty({ message: 'Tanggal mulai wajib diisi' })
  start_date!: string;

  @IsDateString({}, { message: 'Format end_date harus tanggal ISO yang valid' })
  @IsNotEmpty({ message: 'Tanggal selesai wajib diisi' })
  end_date!: string;
}
