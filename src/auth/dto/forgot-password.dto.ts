import { IsNotEmpty, IsString, Length, Matches, MinLength } from 'class-validator';

export class ForgotPasswordRequestDto {
  @IsString({ message: 'Identifier harus berupa teks' })
  @IsNotEmpty({ message: 'Nomor HP atau username wajib diisi' })
  identifier!: string;
}

export class ForgotPasswordVerifyOtpDto {
  @IsString({ message: 'Identifier harus berupa teks' })
  @IsNotEmpty({ message: 'Nomor HP atau username wajib diisi' })
  identifier!: string;

  @IsString({ message: 'Kode OTP harus berupa teks' })
  @IsNotEmpty({ message: 'Kode OTP wajib diisi' })
  @Length(6, 6, { message: 'Kode OTP harus terdiri dari 6 digit' })
  @Matches(/^\d{6}$/, { message: 'Kode OTP harus berupa 6 digit angka' })
  otp!: string;
}

export class ResetPasswordDto {
  @IsString({ message: 'Token reset harus berupa teks' })
  @IsNotEmpty({ message: 'Token reset password wajib diisi' })
  resetToken!: string;

  @IsString({ message: 'Password baru harus berupa teks' })
  @IsNotEmpty({ message: 'Password baru wajib diisi' })
  @MinLength(8, { message: 'Password minimal 8 karakter.' })
  newPassword!: string;

  @IsString({ message: 'Konfirmasi password harus berupa teks' })
  @IsNotEmpty({ message: 'Konfirmasi password wajib diisi' })
  confirmPassword!: string;
}
