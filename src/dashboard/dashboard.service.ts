import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { PrismaService } from '../lib/prisma.service';
import {
  Jurusan,
  StatusAkhirSeleksi,
  StatusDocument,
  VerificationStatus,
} from '../../generated/prisma/client';

const ALL_MAJORS: Jurusan[] = [
  Jurusan.AK,
  Jurusan.ATP,
  Jurusan.DKV,
  Jurusan.TKJ,
  Jurusan.TKR,
];

const JURUSAN_NAMES: Record<Jurusan, string> = {
  [Jurusan.AK]: 'Akuntansi (AK)',
  [Jurusan.ATP]: 'Agribisnis Tanaman Perkebunan (ATP)',
  [Jurusan.DKV]: 'Desain Komunikasi Visual (DKV)',
  [Jurusan.TKJ]: 'Teknik Komputer & Jaringan (TKJ)',
  [Jurusan.TKR]: 'Teknik Kendaraan Ringan (TKR)',
};

const DEFAULT_QUOTAS: Record<Jurusan, number> = {
  [Jurusan.TKJ]: 80,
  [Jurusan.TKR]: 100,
  [Jurusan.ATP]: 60,
  [Jurusan.AK]: 60,
  [Jurusan.DKV]: 60,
};

@Injectable()
export class DashboardService {
  private readonly prisma = PrismaService;

  async getSummary(academicYearId: number) {
    try {
      const [
        totalPendaftar,
        verificationGroups,
        studentsNeedRevision,
        documentGroups,
        pilihan1Groups,
        legacyPilihan1Groups,
        pilihan2Groups,
        dbQuotas,
        totalSelectionRows,
        selectionAcceptedGroups,
        selectionRejectedGroups,
        latestStudents,
      ] = await Promise.all([
        // 1. Total seluruh siswa unik
        this.prisma.students.count({
          where: { academic_year_id: academicYearId },
        }),

        // 2. Jumlah siswa berdasarkan verification_status
        this.prisma.students.groupBy({
          by: ['verification_status'],
          where: { academic_year_id: academicYearId },
          _count: { id: true },
        }),

        // 3. Jumlah siswa unik yang memiliki minimal 1 dokumen berstatus REVISI
        this.prisma.students.count({
          where: {
            academic_year_id: academicYearId,
            documents: {
              some: {
                status: StatusDocument.REVISI,
              },
            },
          },
        }),

        // 4. Statistik dokumen berdasarkan status (jumlah dokumen, bukan jumlah siswa)
        this.prisma.documents.groupBy({
          by: ['status'],
          where: {
            student: {
              academic_year_id: academicYearId,
            },
          },
          _count: { id: true },
        }),

        // 5a. Jumlah pendaftar berdasarkan jurusan_pilihan_1
        this.prisma.students.groupBy({
          by: ['jurusan_pilihan_1'],
          where: {
            academic_year_id: academicYearId,
            jurusan_pilihan_1: { not: null },
          },
          _count: { id: true },
        }),

        // 5b. Fallback untuk data lama yang jurusan_pilihan_1 masih null
        this.prisma.students.groupBy({
          by: ['jurusan'],
          where: {
            academic_year_id: academicYearId,
            jurusan_pilihan_1: null,
          },
          _count: { id: true },
        }),

        // 5c. Jumlah pendaftar berdasarkan jurusan_pilihan_2
        this.prisma.students.groupBy({
          by: ['jurusan_pilihan_2'],
          where: {
            academic_year_id: academicYearId,
            jurusan_pilihan_2: { not: null },
          },
          _count: { id: true },
        }),

        // 6. Kuota per jurusan dari DB
        this.prisma.major_quotas.findMany({
          where: { academic_year_id: academicYearId },
        }),

        // 7a. Cek apakah seleksi sudah pernah dijalankan
        this.prisma.student_ranking.count({
          where: { academic_year_id: academicYearId },
        }),

        // 7b. Jumlah siswa DITERIMA per jurusan_diterima
        this.prisma.student_ranking.groupBy({
          by: ['jurusan_diterima'],
          where: {
            academic_year_id: academicYearId,
            status_akhir: StatusAkhirSeleksi.DITERIMA,
            jurusan_diterima: { not: null },
          },
          _count: { id: true },
        }),

        // 7c. Jumlah siswa TIDAK_DITERIMA per jurusan_pilihan_1 / jurusan
        this.prisma.student_ranking.groupBy({
          by: ['jurusan'],
          where: {
            academic_year_id: academicYearId,
            status_akhir: StatusAkhirSeleksi.TIDAK_DITERIMA,
          },
          _count: { id: true },
        }),

        // 8. 10 Pendaftar terbaru berdasarkan waktu pendaftaran
        this.prisma.students.findMany({
          where: { academic_year_id: academicYearId },
          take: 10,
          orderBy: { created_at: 'desc' },
          select: {
            id: true,
            no_daftar: true,
            nama: true,
            nisn: true,
            jurusan: true,
            jurusan_pilihan_1: true,
            jurusan_pilihan_2: true,
            created_at: true,
            verification_status: true,
          },
        }),
      ]);

      // Map status verifikasi siswa
      const verifMap: Record<VerificationStatus, number> = {
        [VerificationStatus.BELUM_SUBMIT]: 0,
        [VerificationStatus.MENUNGGU_VALIDASI]: 0,
        [VerificationStatus.REVISI]: 0,
        [VerificationStatus.TERVERIFIKASI]: 0,
        [VerificationStatus.DITOLAK]: 0,
      };
      for (const row of verificationGroups) {
        verifMap[row.verification_status] = row._count.id;
      }

      // Map jumlah dokumen per status
      const docMap: Record<StatusDocument, number> = {
        [StatusDocument.PENDING]: 0,
        [StatusDocument.APPROVED]: 0,
        [StatusDocument.REVISI]: 0,
        [StatusDocument.REJECTED]: 0,
      };
      for (const row of documentGroups) {
        docMap[row.status] = row._count.id;
      }

      // Map Pilihan 1 & Pilihan 2 per jurusan
      const pilihan1Map = new Map<Jurusan, number>();
      for (const row of pilihan1Groups) {
        if (row.jurusan_pilihan_1) {
          pilihan1Map.set(
            row.jurusan_pilihan_1,
            (pilihan1Map.get(row.jurusan_pilihan_1) ?? 0) + row._count.id,
          );
        }
      }
      for (const row of legacyPilihan1Groups) {
        pilihan1Map.set(
          row.jurusan,
          (pilihan1Map.get(row.jurusan) ?? 0) + row._count.id,
        );
      }

      const pilihan2Map = new Map<Jurusan, number>();
      for (const row of pilihan2Groups) {
        if (row.jurusan_pilihan_2) {
          pilihan2Map.set(row.jurusan_pilihan_2, row._count.id);
        }
      }

      // Map Kuota per jurusan
      const quotaMap = new Map<Jurusan, number>();
      for (const q of dbQuotas) {
        quotaMap.set(q.jurusan, q.quota);
      }

      // Map Hasil Seleksi tersimpan
      const hasSelection = totalSelectionRows > 0;
      const acceptedPerMajor = new Map<Jurusan, number>();
      const rejectedPerMajor = new Map<Jurusan, number>();
      let totalDiterima = 0;
      let totalTidakDiterima = 0;

      if (hasSelection) {
        for (const row of selectionAcceptedGroups) {
          if (row.jurusan_diterima) {
            acceptedPerMajor.set(row.jurusan_diterima, row._count.id);
            totalDiterima += row._count.id;
          }
        }
        for (const row of selectionRejectedGroups) {
          rejectedPerMajor.set(row.jurusan, row._count.id);
          totalTidakDiterima += row._count.id;
        }
      }

      // Susun statistik per jurusan (memisahkan pilihan 1, pilihan 2, dan total pilihan)
      const majorStats = ALL_MAJORS.map((jurusan) => {
        const kuota = quotaMap.get(jurusan) ?? DEFAULT_QUOTAS[jurusan];
        const pilihan1Count = pilihan1Map.get(jurusan) ?? 0;
        const pilihan2Count = pilihan2Map.get(jurusan) ?? 0;
        const totalPilihanJurusan = pilihan1Count + pilihan2Count;
        const diterima = hasSelection ? (acceptedPerMajor.get(jurusan) ?? 0) : 0;
        const tidakDiterima = hasSelection
          ? (rejectedPerMajor.get(jurusan) ?? 0)
          : 0;
        const sisaKuota = Math.max(0, kuota - diterima);
        const persentaseTerisi =
          kuota > 0
            ? Math.min(100, Number(((diterima / kuota) * 100).toFixed(1)))
            : 0;

        return {
          jurusan,
          nama_jurusan: JURUSAN_NAMES[jurusan],
          kuota,
          pendaftar_pilihan_1: pilihan1Count,
          pendaftar_pilihan_2: pilihan2Count,
          total_pilihan: totalPilihanJurusan,
          diterima,
          tidak_diterima: tidakDiterima,
          sisa_kuota: sisaKuota,
          persentase_terisi: persentaseTerisi,
        };
      });

      const totalPilihanKeseluruhan = majorStats.reduce(
        (acc, m) => acc + m.total_pilihan,
        0,
      );

      return {
        success: true,
        message: 'Berhasil mengambil ringkasan dashboard PPDB',
        data: {
          summary_cards: {
            total_pendaftar: totalPendaftar,
            terverifikasi: verifMap[VerificationStatus.TERVERIFIKASI],
            menunggu_verifikasi: verifMap[VerificationStatus.MENUNGGU_VALIDASI],
            dokumen_perlu_revisi: studentsNeedRevision,
            ditolak: verifMap[VerificationStatus.DITOLAK],
            belum_submit: verifMap[VerificationStatus.BELUM_SUBMIT],
            siswa_diterima: hasSelection ? totalDiterima : null,
            siswa_tidak_diterima: hasSelection ? totalTidakDiterima : null,
          },
          jurusan_stats: {
            total_siswa_unik: totalPendaftar,
            total_pilihan_jurusan: totalPilihanKeseluruhan,
            items: majorStats,
          },
          document_stats: {
            PENDING: docMap[StatusDocument.PENDING],
            APPROVED: docMap[StatusDocument.APPROVED],
            REVISI: docMap[StatusDocument.REVISI],
            REJECTED: docMap[StatusDocument.REJECTED],
            total_dokumen:
              docMap[StatusDocument.PENDING] +
              docMap[StatusDocument.APPROVED] +
              docMap[StatusDocument.REVISI] +
              docMap[StatusDocument.REJECTED],
          },
          selection_stats: {
            has_selection: hasSelection,
            total_peserta_seleksi: totalSelectionRows,
            total_diterima: hasSelection ? totalDiterima : 0,
            total_tidak_diterima: hasSelection ? totalTidakDiterima : 0,
            per_jurusan: majorStats.map((m) => ({
              jurusan: m.jurusan,
              nama_jurusan: m.nama_jurusan,
              kuota: m.kuota,
              diterima: m.diterima,
              tidak_diterima: m.tidak_diterima,
              sisa_kuota: m.sisa_kuota,
              persentase_terisi: m.persentase_terisi,
            })),
          },
          latest_students: latestStudents.map((student) => ({
            id: student.id,
            no_daftar: student.no_daftar,
            nama: student.nama,
            nisn: student.nisn,
            jurusan_pilihan_1: student.jurusan_pilihan_1 ?? student.jurusan,
            jurusan_pilihan_2: student.jurusan_pilihan_2 ?? null,
            created_at: student.created_at,
            verification_status: student.verification_status,
          })),
        },
      };
    } catch (error) {
      console.error('Error getSummary dashboard:', error);
      throw new InternalServerErrorException(
        'Gagal mengambil data ringkasan dashboard',
      );
    }
  }
}
