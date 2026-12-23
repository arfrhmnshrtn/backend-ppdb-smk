import { Test, TestingModule } from '@nestjs/testing';
import { DashboardService } from './dashboard.service';
import {
  Jurusan,
  StatusDocument,
  VerificationStatus,
} from '../../generated/prisma/client';

jest.mock('../lib/prisma.service', () => ({
  PrismaService: {},
}));

describe('DashboardService – Ringkasan Informasi PPDB', () => {
  let service: DashboardService;

  it('menghitung statistik siswa, siswa revisi unik, statistik dokumen, jurusan pilihan 1/2, kuota, dan empty state seleksi', async () => {
    const mockPrisma = {
      students: {
        count: jest
          .fn()
          .mockResolvedValueOnce(15) // total_pendaftar
          .mockResolvedValueOnce(2), // studentsNeedRevision (unik)
        groupBy: jest
          .fn()
          .mockResolvedValueOnce([
            { verification_status: VerificationStatus.TERVERIFIKASI, _count: { id: 10 } },
            { verification_status: VerificationStatus.MENUNGGU_VALIDASI, _count: { id: 3 } },
            { verification_status: VerificationStatus.DITOLAK, _count: { id: 2 } },
          ])
          .mockResolvedValueOnce([
            { jurusan_pilihan_1: Jurusan.TKJ, _count: { id: 8 } },
            { jurusan_pilihan_1: Jurusan.AK, _count: { id: 7 } },
          ])
          .mockResolvedValueOnce([]) // legacyPilihan1Groups
          .mockResolvedValueOnce([
            { jurusan_pilihan_2: Jurusan.DKV, _count: { id: 5 } },
          ]),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 15,
            no_daftar: 'SPMB-0015',
            nama: 'Budi',
            nisn: '1234567890',
            jurusan: Jurusan.TKJ,
            jurusan_pilihan_1: Jurusan.TKJ,
            jurusan_pilihan_2: Jurusan.DKV,
            created_at: new Date(),
            verification_status: VerificationStatus.TERVERIFIKASI,
          },
        ]),
      },
      documents: {
        groupBy: jest.fn().mockResolvedValue([
          { status: StatusDocument.PENDING, _count: { id: 12 } },
          { status: StatusDocument.APPROVED, _count: { id: 40 } },
          { status: StatusDocument.REVISI, _count: { id: 5 } },
          { status: StatusDocument.REJECTED, _count: { id: 3 } },
        ]),
      },
      major_quotas: {
        findMany: jest.fn().mockResolvedValue([
          { jurusan: Jurusan.TKJ, quota: 36 },
          { jurusan: Jurusan.AK, quota: 30 },
        ]),
      },
      student_ranking: {
        count: jest.fn().mockResolvedValue(0), // Seleksi belum dijalankan
        groupBy: jest.fn().mockResolvedValue([]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [DashboardService],
    }).compile();

    service = module.get<DashboardService>(DashboardService);
    Object.defineProperty(service, 'prisma', { value: mockPrisma });

    const res = await service.getSummary(1);
    expect(res.success).toBe(true);

    // 7 Kartu Statistik
    expect(res.data.summary_cards.total_pendaftar).toBe(15);
    expect(res.data.summary_cards.terverifikasi).toBe(10);
    expect(res.data.summary_cards.menunggu_verifikasi).toBe(3);
    expect(res.data.summary_cards.dokumen_perlu_revisi).toBe(2);
    expect(res.data.summary_cards.ditolak).toBe(2);
    // Karena seleksi belum dijalankan, tidak menganggap seluruh siswa tidak diterima
    expect(res.data.summary_cards.siswa_diterima).toBeNull();
    expect(res.data.summary_cards.siswa_tidak_diterima).toBeNull();
    expect(res.data.selection_stats.has_selection).toBe(false);

    // Statistik Dokumen (60 dokumen total, terpisah dari 15 siswa)
    expect(res.data.document_stats.PENDING).toBe(12);
    expect(res.data.document_stats.APPROVED).toBe(40);
    expect(res.data.document_stats.REVISI).toBe(5);
    expect(res.data.document_stats.REJECTED).toBe(3);
    expect(res.data.document_stats.total_dokumen).toBe(60);

    // Jurusan stats (memisahkan siswa unik vs total pilihan jurusan)
    expect(res.data.jurusan_stats.total_siswa_unik).toBe(15);
    expect(res.data.jurusan_stats.total_pilihan_jurusan).toBe(20); // 15 pilihan 1 + 5 pilihan 2
    const tkjStat = res.data.jurusan_stats.items.find(
      (i) => i.jurusan === Jurusan.TKJ,
    );
    expect(tkjStat?.kuota).toBe(36);
    expect(tkjStat?.pendaftar_pilihan_1).toBe(8);
    expect(tkjStat?.sisa_kuota).toBe(36);

    // Latest students
    expect(res.data.latest_students).toHaveLength(1);
  });
});
