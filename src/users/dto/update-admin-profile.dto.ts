import {
  IsNotEmpty,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';

export class UpdateAdminProfileDto {
  @IsString({ message: 'Nama lengkap harus berupa teks' })
  @IsNotEmpty({ message: 'Nama lengkap tidak boleh kosong' })
  name!: string;

  @IsString({ message: 'Username harus berupa teks' })
  @IsNotEmpty({ message: 'Username tidak boleh kosong' })
  @Matches(/^[a-zA-Z0-9_.-]{3,50}$/, {
    message:
      'Username hanya boleh berisi huruf, angka, titik, underscore, atau strip (3-50 karakter)',
  })
  username!: string;
}

export class RequestPhoneChangeOtpDto {
  @IsString({ message: 'Nomor HP harus berupa teks' })
  @IsNotEmpty({ message: 'Nomor HP baru wajib diisi' })
  @Matches(/^(?:\+?62|0)?8[1-9][0-9]{6,11}$/, {
    message:
      'Format nomor WhatsApp tidak valid. Gunakan format 08xxxxxxxxxx atau 628xxxxxxxxxx',
  })
  no_hp!: string;
}

export class VerifyPhoneChangeOtpDto {
  @IsString({ message: 'Nomor HP harus berupa teks' })
  @IsNotEmpty({ message: 'Nomor HP baru wajib diisi' })
  no_hp!: string;

  @IsString({ message: 'Kode OTP harus berupa teks' })
  @IsNotEmpty({ message: 'Kode OTP wajib diisi' })
  @Length(6, 6, { message: 'Kode OTP harus terdiri dari 6 digit' })
  @Matches(/^\d{6}$/, { message: 'Kode OTP harus berupa 6 digit angka' })
  otp!: string;
}

export class UpdateAdminPasswordDto {
  @IsString({ message: 'Password lama harus berupa teks' })
  @IsNotEmpty({ message: 'Password lama wajib diisi' })
  oldPassword!: string;

  @IsString({ message: 'Password baru harus berupa teks' })
  @IsNotEmpty({ message: 'Password baru wajib diisi' })
  @MinLength(8, { message: 'Password baru minimal 8 karakter' })
  newPassword!: string;

  @IsString({ message: 'Konfirmasi password harus berupa teks' })
  @IsNotEmpty({ message: 'Konfirmasi password wajib diisi' })
  confirmPassword!: string;
}
