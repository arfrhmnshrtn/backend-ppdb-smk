import {
  BadRequestException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { CreateUploadFileDto } from './dto/create-upload-file.dto';
import { UpdateUploadFileDto } from './dto/update-upload-file.dto';
import { PrismaService } from '../lib/prisma.service.js';
import { ValidationsService } from '../validations/validations.service';
import { Jurusan } from '../../generated/prisma/client';
import * as fs from 'fs/promises';

export type UploadFileFields = {
  surat_keterangan_lulus?: Express.Multer.File[];
  raport?: Express.Multer.File[];
  ktp_ayah?: Express.Multer.File[];
  ktp_ibu?: Express.Multer.File[];
  kartu_keluarga?: Express.Multer.File[];
  akta_kelahiran?: Express.Multer.File[];
  pas_foto?: Express.Multer.File[];
  sptjm?: Express.Multer.File[];
  kip?: Express.Multer.File[];
  paiagam?: Express.Multer.File[];
  sk_osis?: Express.Multer.File[];
  sk_pramuka?: Express.Multer.File[];
};

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

@Injectable()
export class UploadFileService {
  private readonly prisma = PrismaService;

  constructor(private validationsService: ValidationsService) {}

  private validateUploadedFilesSize(files: UploadFileFields) {
    if (!files) return;
    for (const [fieldName, fileArray] of Object.entries(files)) {
      if (fileArray && fileArray.length > 0) {
        for (const file of fileArray) {
          if (file.size > MAX_FILE_SIZE) {
            throw new BadRequestException(
              `Ukuran file pada ${fieldName} melebihi batas maksimal 5MB`,
            );
          }
        }
      }
    }
  }

  private async processDocument(
    studentId: number,
    userId: number,
    documentName: string,
    fileArray?: Express.Multer.File[],
    existingDocument?: any,
  ) {
    if (!fileArray || fileArray.length === 0) return;

    const filename = fileArray[0].filename;
    const filePath = `/uploads/${userId}/${filename}`;

    // Pastikan document_type ada
    const docType = await this.prisma.document_types.upsert({
      where: { name: documentName },
      update: {},
      create: { name: documentName },
    });

    if (existingDocument) {
      // Hapus file lama jika ada
      if (existingDocument.file_path) {
        await this.deleteFileSafely(existingDocument.file_path);
      }

      await this.prisma.documents.update({
        where: { id: existingDocument.id },
        data: {
          file_path: filePath,
          status: 'PENDING', // Kembali ke PENDING setelah direvisi
          keterangan: null, // Hapus keterangan karena dokumen sudah direvisi
        },
      });
    } else {
      await this.prisma.documents.create({
        data: {
          id_student: studentId,
          id_document_type: docType.id,
          file_path: filePath,
          status: 'PENDING',
        },
      });
    }
  }

  private async deleteFileSafely(filePath: string) {
    try {
      const fullPath = filePath.startsWith('/') ? `.${filePath}` : filePath;
      await fs.access(fullPath);
      await fs.unlink(fullPath);
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code !== 'ENOENT') {
        console.error(`Gagal menghapus file lama di ${filePath}:`, error);
      }
    }
  }

  async uploadFile(
    dto: CreateUploadFileDto,
    files: UploadFileFields,
    userId: number,
  ) {
    try {
      this.validateUploadedFilesSize(files);

      const existingStudent = await this.prisma.students.findFirst({
        where: { id_user: userId },
      });

      if (existingStudent) {
        throw new BadRequestException(
          'User sudah pernah mengisi data pendaftaran',
        );
      }

      const pilihan1 = dto.jurusan_pilihan_1 ?? dto.jurusan;
      const pilihan2 = dto.jurusan_pilihan_2 ?? null;

      if (!pilihan1) {
        throw new BadRequestException('Jurusan pilihan 1 wajib diisi');
      }

      if (pilihan2 && pilihan2 === pilihan1) {
        throw new BadRequestException(
          'Jurusan pilihan 1 dan pilihan 2 tidak boleh sama',
        );
      }

      const activeYear = await this.prisma.academicYear.findFirst({
        where: { is_active: true },
      });

      if (!activeYear) {
        throw new BadRequestException(
          'Pendaftaran PPDB belum dibuka (belum ada tahun ajaran aktif)',
        );
      }

      if (activeYear.is_locked) {
        throw new ForbiddenException(
          `Pendaftaran untuk tahun ajaran ${activeYear.name} sedang dikunci`,
        );
      }

      const crypto = require('crypto');
      let no_daftar = '';
      for (let attempt = 0; attempt < 5; attempt++) {
        const randomNum = crypto.randomInt(100000, 999999);
        const candidate = `SPMB-${randomNum}`;
        const exists = await this.prisma.students.findFirst({
          where: {
            academic_year_id: activeYear.id,
            no_daftar: candidate,
          },
          select: { id: true },
        });
        if (!exists) {
          no_daftar = candidate;
          break;
        }
      }
      if (!no_daftar) {
        no_daftar = `SPMB-${Date.now().toString().slice(-6)}`;
      }

      // 1. Simpan data student
      const student = await this.prisma.students.create({
        data: {
          id_user: userId,
          academic_year_id: activeYear.id,
          no_daftar: no_daftar,
          nama: dto.nama,
          no_hp: dto.no_hp,
          nisn: dto.nisn,
          asal_sekolah: dto.asal_sekolah,
          akreditasi_sekolah: dto.akreditasi_sekolah,
          alamat: dto.alamat,
          jurusan: pilihan1,
          jurusan_pilihan_1: pilihan1,
          jurusan_pilihan_2: pilihan2,
        },
      });

      // 2. Simpan semua file sebagai documents
      const documentFields = [
        'surat_keterangan_lulus',
        'raport',
        'ktp_ayah',
        'ktp_ibu',
        'kartu_keluarga',
        'akta_kelahiran',
        'pas_foto',
        'sptjm',
        'kip',
        'paiagam',
        'sk_osis',
        'sk_pramuka',
      ];

      for (const field of documentFields) {
        if (files[field as keyof UploadFileFields]) {
          await this.processDocument(
            student.id,
            userId,
            field,
            files[field as keyof UploadFileFields],
          );
        }
      }

      // 3. Update status verifikasi otomatis setelah submit berkas awal
      await this.validationsService.updateStudentVerificationStatus(student.id);

      return {
        status: true,
        message: 'Berkas berhasil diupload',
        metadata: {
          statusCode: HttpStatus.CREATED,
        },
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }
      if (error instanceof Error) {
        console.error('Error message:', error.message);
      }
      throw new InternalServerErrorException(
        'Terjadi kesalahan saat upload berkas',
      );
    }
  }

  async updateFile(
    dto: UpdateUploadFileDto,
    files: UploadFileFields,
    userId: number,
  ) {
    try {
      this.validateUploadedFilesSize(files);

      const student = await this.prisma.students.findFirst({
        where: { id_user: userId },
        include: {
          academicYear: true,
          documents: {
            include: { document_type: true },
          },
        },
      });

      if (!student) {
        throw new NotFoundException('Data siswa tidak ditemukan');
      }

      if (!student.academicYear.is_active || student.academicYear.is_locked) {
        throw new ForbiddenException(
          'Periode pendaftaran sudah berakhir atau dikunci. Berkas tidak dapat diubah.',
        );
      }

      // Validasi: Cek apakah ada dokumen yang berstatus REVISI
      const hasRevisi = student.documents.some(
        (doc) => doc.status === 'REVISI',
      );
      if (!hasRevisi && student.documents.length > 0) {
        throw new BadRequestException(
          'Berkas tidak bisa diupdate. Hanya berkas dengan status REVISI yang dapat diubah.',
        );
      }

      const pilihan1 = dto.jurusan_pilihan_1 ?? dto.jurusan;
      const pilihan2 =
        dto.jurusan_pilihan_2 !== undefined ? dto.jurusan_pilihan_2 : undefined;

      if (pilihan1 && pilihan2 && pilihan1 === pilihan2) {
        throw new BadRequestException(
          'Jurusan pilihan 1 dan pilihan 2 tidak boleh sama',
        );
      }

      // Update data student
      await this.prisma.students.update({
        where: { id: student.id },
        data: {
          nama: dto.nama,
          no_hp: dto.no_hp,
          nisn: dto.nisn,
          asal_sekolah: dto.asal_sekolah,
          akreditasi_sekolah: dto.akreditasi_sekolah,
          alamat: dto.alamat,
          ...(pilihan1
            ? { jurusan: pilihan1, jurusan_pilihan_1: pilihan1 }
            : {}),
          ...(pilihan2 !== undefined ? { jurusan_pilihan_2: pilihan2 } : {}),
        },
      });

      // Update files
      const documentFields = [
        'surat_keterangan_lulus',
        'raport',
        'ktp_ayah',
        'ktp_ibu',
        'kartu_keluarga',
        'akta_kelahiran',
        'pas_foto',
        'sptjm',
        'kip',
        'paiagam',
        'sk_osis',
        'sk_pramuka',
      ];

      for (const field of documentFields) {
        if (files[field as keyof UploadFileFields]) {
          const existingDoc = student.documents.find(
            (d) => d.document_type.name === field,
          );
          await this.processDocument(
            student.id,
            userId,
            field,
            files[field as keyof UploadFileFields],
            existingDoc,
          );
        }
      }

      // Update status verifikasi otomatis setelah revisi via modul berkas
      await this.validationsService.updateStudentVerificationStatus(student.id);

      return {
        status: true,
        message: 'Berkas berhasil diupdate',
        metadata: {
          statusCode: HttpStatus.OK,
        },
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      if (error instanceof Error) {
        console.error('Error message:', error.message);
      }
      throw new InternalServerErrorException(
        'Terjadi kesalahan saat update berkas',
      );
    }
  }

  async findAllBerkas(
    userId: number,
    jurusan?: string,
    academicYearId?: number,
  ) {
    try {
      const admin = await this.prisma.user.findFirst({
        where: { id: userId, role: 'ADMIN' },
      });

      if (!admin) {
        throw new ForbiddenException(
          'Anda tidak memiliki akses untuk melihat berkas. Fitur ini khusus ADMIN.',
        );
      }

      const normalizedJurusan = jurusan?.trim().toUpperCase();
      if (
        normalizedJurusan &&
        !Object.values(Jurusan).includes(normalizedJurusan as Jurusan)
      ) {
        throw new BadRequestException('Filter jurusan tidak valid');
      }

      const studentsData = await this.prisma.students.findMany({
        where: {
          ...(academicYearId ? { academic_year_id: academicYearId } : {}),
          ...(normalizedJurusan
            ? {
                OR: [
                  { jurusan: normalizedJurusan as Jurusan },
                  { jurusan_pilihan_1: normalizedJurusan as Jurusan },
                ],
              }
            : {}),
        },
        include: {
          user: { select: { no_hp: true } },
          documents: {
            include: {
              document_type: true,
            },
          },
          whatsappNotifications: {
            orderBy: { created_at: 'desc' },
            take: 1,
          },
        },
      });

      // Format response agar lebih mudah dibaca oleh frontend
      const formattedData = studentsData.map((student) => {
        const files: Record<string, any> = {};
        student.documents.forEach((doc) => {
          const publicPath = doc.file_path
            ? doc.file_path.replace(/^\/uploads/, '/files')
            : null;

          files[doc.document_type.name] = {
            id: doc.id,
            path: publicPath,
            status: doc.status,
            keterangan: doc.keterangan,
            updated_at: doc.updated_at,
          };
        });

        const latestWa = student.whatsappNotifications?.[0] || null;

        return {
          id: student.id,
          no_daftar: student.no_daftar,
          nama: student.nama,
          no_hp: student.no_hp || student.user.no_hp,
          nisn: student.nisn,
          asal_sekolah: student.asal_sekolah,
          akreditasi_sekolah: student.akreditasi_sekolah,
          alamat: student.alamat,
          jurusan: student.jurusan,
          jurusan_pilihan_1: student.jurusan_pilihan_1 ?? student.jurusan,
          jurusan_pilihan_2: student.jurusan_pilihan_2 ?? null,
          created_at: student.created_at,
          berkas: files,
          whatsapp_notification: latestWa
            ? {
                id: latestWa.id,
                status: latestWa.status,
                attempts: latestWa.attempts,
                can_retry: latestWa.status !== 'SENT' && latestWa.attempts < 5,
                fonnte_response: latestWa.fonnte_response,
                sent_at: latestWa.sent_at,
                last_attempt_at: latestWa.last_attempt_at,
              }
            : null,
        };
      });

      return {
        status: true,
        message: 'Data berhasil ditemukan',
        metadata: {
          statusCode: HttpStatus.OK,
          length: formattedData.length,
        },
        data: formattedData,
      };
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      if (error instanceof Error) {
        console.error('Error message:', error.message);
      }
      throw new InternalServerErrorException(
        'Terjadi kesalahan saat findall berkas',
      );
    }
  }

  async findBerkasByStudentId(
    userId: number,
    studentId: number,
    academicYearId?: number,
  ) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
      });

      const studentData = await this.prisma.students.findUnique({
        where: { id: studentId },
        include: {
          user: { select: { no_hp: true } },
          documents: {
            include: {
              document_type: true,
            },
          },
          whatsappNotifications: {
            orderBy: { created_at: 'desc' },
            take: 1,
          },
        },
      });

      if (!studentData) {
        throw new NotFoundException('Data siswa tidak ditemukan');
      }

      if (user?.role !== 'ADMIN' && studentData.id_user !== userId) {
        throw new ForbiddenException(
          'Anda tidak memiliki akses untuk melihat berkas siswa ini.',
        );
      }

      if (
        user?.role === 'ADMIN' &&
        academicYearId &&
        studentData.academic_year_id !== academicYearId
      ) {
        throw new ForbiddenException(
          'Siswa tidak termasuk dalam tahun ajaran yang dipilih',
        );
      }

      const files: Record<string, any> = {};
      studentData.documents.forEach((doc) => {
        // Map /uploads/ path to relative URL /files/ for public access
        const publicPath = doc.file_path
          ? doc.file_path.replace(/^\/uploads/, '/files')
          : null;

        files[doc.document_type.name] = {
          id: doc.id,
          path: publicPath,
          status: doc.status,
          keterangan: doc.keterangan,
          updated_at: doc.updated_at,
        };
      });

      const latestWa = studentData.whatsappNotifications?.[0] || null;

      return {
        status: true,
        message: 'Data berkas berhasil ditemukan',
        metadata: {
          statusCode: HttpStatus.OK,
        },
        data: {
          id: studentData.id,
          no_daftar: studentData.no_daftar,
          nama: studentData.nama,
          no_hp: studentData.no_hp || studentData.user.no_hp,
          nisn: studentData.nisn,
          asal_sekolah: studentData.asal_sekolah,
          akreditasi_sekolah: studentData.akreditasi_sekolah,
          alamat: studentData.alamat,
          jurusan: studentData.jurusan,
          jurusan_pilihan_1:
            studentData.jurusan_pilihan_1 ?? studentData.jurusan,
          jurusan_pilihan_2: studentData.jurusan_pilihan_2 ?? null,
          created_at: studentData.created_at,
          berkas: files,
          whatsapp_notification: latestWa
            ? {
                id: latestWa.id,
                status: latestWa.status,
                attempts: latestWa.attempts,
                can_retry: latestWa.status !== 'SENT' && latestWa.attempts < 5,
                fonnte_response: latestWa.fonnte_response,
                sent_at: latestWa.sent_at,
                last_attempt_at: latestWa.last_attempt_at,
              }
            : null,
        },
      };
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      if (error instanceof Error) {
        console.error('Error message:', error.message);
      }
      throw new InternalServerErrorException(
        'Terjadi kesalahan saat mencari berkas',
      );
    }
  }
}
