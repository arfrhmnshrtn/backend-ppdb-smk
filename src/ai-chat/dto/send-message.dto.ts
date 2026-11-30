import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

const MAX_MESSAGE_LENGTH = Number(process.env.AI_CHAT_MAX_MESSAGE_LENGTH) || 1000;
const MAX_HISTORY_LENGTH = Number(process.env.AI_CHAT_MAX_HISTORY) || 10;

export class ChatHistoryItemDto {
  @IsString({ message: 'Role riwayat percakapan harus berupa string' })
  @IsIn(['user', 'model'], {
    message: 'Role riwayat percakapan hanya boleh bernilai user atau model',
  })
  role!: 'user' | 'model';

  @IsString({ message: 'Isi pesan riwayat harus berupa teks' })
  @IsNotEmpty({ message: 'Isi pesan riwayat tidak boleh kosong' })
  @MaxLength(4000, { message: 'Isi pesan riwayat terlalu panjang' })
  text!: string;
}

export class SendMessageDto {
  @IsString({ message: 'Pesan harus berupa teks' })
  @IsNotEmpty({ message: 'Pesan tidak boleh kosong' })
  @MaxLength(MAX_MESSAGE_LENGTH, {
    message: `Pesan melebihi batas maksimal ${MAX_MESSAGE_LENGTH} karakter`,
  })
  message!: string;

  @IsOptional()
  @IsArray({ message: 'Format history harus berupa array' })
  @ArrayMaxSize(MAX_HISTORY_LENGTH, {
    message: `Riwayat percakapan maksimal ${MAX_HISTORY_LENGTH} pesan sebelumnya`,
  })
  @ValidateNested({ each: true })
  @Type(() => ChatHistoryItemDto)
  history?: ChatHistoryItemDto[];
}
