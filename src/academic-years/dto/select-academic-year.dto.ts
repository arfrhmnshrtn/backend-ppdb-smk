import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class SelectAcademicYearDto {
  @Type(() => Number)
  @IsInt({ message: 'academic_year_id harus berupa bilangan bulat' })
  @Min(1, { message: 'academic_year_id harus lebih besar dari 0' })
  academic_year_id!: number;
}
