import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../lib/prisma.service';
import { Jurusan } from '../../../generated/prisma/client';
import { formatTanggalIndonesia } from '../../cards/helpers/format-date.helper';

const JURUSAN_INFO: Record<Jurusan, { nama: string; deskripsi: string }> = {
  [Jurusan.TKJ]: {
    nama: 'Teknik Komputer dan Jaringan (TKJ)',
    deskripsi:
      'Mempelajari perakitan komputer, instalasi jaringan LAN/WAN, administrasi server, keamanan jaringan, dan teknologi cloud/mikrotik.',
  },
  [Jurusan.TKR]: {
    nama: 'Teknik Kendaraan Ringan (TKR)',
    deskripsi:
      'Mempelajari perawatan, perbaikan mesin kendaraan ringan/mobil, kelistrikan otomotif, sistem sasis, dan teknologi otomotif modern.',
  },
  [Jurusan.ATP]: {
    nama: 'Agribisnis Tanaman Perkebunan (ATP)',
    deskripsi:
      'Mempelajari budidaya tanaman perkebunan, pengelolaan lahan, pembibitan, pengendalian hama/penyakit, dan manajemen agribisnis perkebunan.',
  },
  [Jurusan.AK]: {
    nama: 'Akuntansi dan Keuangan Lembaga (AK)',
    deskripsi:
      'Mempelajari pencatatan transaksi keuangan, penyusunan laporan keuangan, akuntansi komputer/MYOB, perpajakan, dan administrasi keuangan.',
  },
  [Jurusan.DKV]: {
    nama: 'Desain Komunikasi Visual (DKV)',
    deskripsi:
      'Mempelajari desain grafis, ilustrasi digital, fotografi, videografi, UI/UX dasar, dan branding kreatif.',
  },
};

const DEFAULT_QUOTAS: Record<Jurusan, number> = {
  [Jurusan.TKJ]: 80,
  [Jurusan.TKR]: 100,
  [Jurusan.ATP]: 60,
  [Jurusan.AK]: 60,
  [Jurusan.DKV]: 60,
};

@Injectable()
export class PpdbContextService {
  private readonly prisma = PrismaService;

  /**
   * Mengambil konteks PPDB resmi berupa informasi umum dan statistik agregat saja.
   * DILARANG keras mengambil data pribadi atau individual siswa.
   */
  async buildSafeContextPrompt(): Promise<string> {
    const activeYear = await this.prisma.academicYear.findFirst({
      where: { is_active: true },
    });

    const academicYearFilter = activeYear
      ? { academic_year_id: activeYear.id }
      : {};

    const [totalPendaftar, groupByJurusan, dbQuotas, testSchedule, announcement] =
      await Promise.all([
        this.prisma.students.count({ where: academicYearFilter }),
        this.prisma.students.groupBy({
          by: ['jurusan'],
          where: academicYearFilter,
          _count: { id: true },
        }),
        this.prisma.major_quotas.findMany({ where: academicYearFilter }),
        this.prisma.test_schedules.findFirst({
          where: academicYearFilter,
          orderBy: { created_at: 'desc' },
          select: {
            tanggal_test: true,
            jam_test: true,
            lokasi_test: true,
          },
        }),
        activeYear
          ? this.prisma.announcement_schedules.findUnique({
              where: { academic_year_id: activeYear.id },
              select: { published_at: true },
            })
          : Promise.resolve(null),
      ]);

    const quotaMap = new Map<Jurusan, number>();
    for (const q of dbQuotas) {
      quotaMap.set(q.jurusan, q.quota);
    }

    const pendaftarPerJurusanMap = new Map<Jurusan, number>();
    for (const g of groupByJurusan) {
      pendaftarPerJurusanMap.set(g.jurusan, g._count.id);
    }

    const jurusanLines = (Object.keys(JURUSAN_INFO) as Jurusan[]).map((kode) => {
      const info = JURUSAN_INFO[kode];
      const kuota = quotaMap.get(kode) ?? DEFAULT_QUOTAS[kode];
      const pendaftar = pendaftarPerJurusanMap.get(kode) ?? 0;
      return `- ${kode} (${info.nama}): Kuota ${kuota} siswa, Pendaftar saat ini ${pendaftar} siswa. Fokus: ${info.deskripsi}`;
    });

    const jadwalUjianText = testSchedule
      ? `Tanggal ${formatTanggalIndonesia(testSchedule.tanggal_test)}, Pukul ${testSchedule.jam_test} WIB, Lokasi: ${testSchedule.lokasi_test}.`
      : 'Jadwal ujian seleksi belum diumumkan oleh panitia.';

    const jadwalPengumumanText = announcement?.published_at
      ? `Dijadwalkan pada ${announcement.published_at.toLocaleString('id-ID', {
          timeZone: 'Asia/Jakarta',
          dateStyle: 'full',
          timeStyle: 'short',
        })} WIB.`
      : 'Jadwal pengumuman kelulusan belum ditetapkan oleh panitia.';

    return [
      '=== DATA RESMI SISTEM PPDB SMKN 1 SIMPANG PEMATANG ===',
      `Total Pendaftar Terdaftar Saat Ini (Agregat): ${totalPendaftar} siswa.`,
      '',
      'INFORMASI JURUSAN & KUOTA:',
      ...jurusanLines,
      '',
      'JADWAL UJIAN SELEKSI:',
      jadwalUjianText,
      '',
      'JADWAL PENGUMUMAN KELULUSAN:',
      jadwalPengumumanText,
      '',
      'ALUR PENDAFTARAN ONLINE:',
      '1. Registrasi akun menggunakan nama, nomor WhatsApp aktif, dan password, lalu verifikasi kode OTP 4 digit yang dikirim ke WhatsApp (berlaku 5 menit).',
      '2. Login ke Portal Siswa menggunakan nomor WhatsApp dan password.',
      '3. Lengkapi formulir biodata (Nama, NISN 10 digit, No. HP, Asal Sekolah, Akreditasi Sekolah, Alamat) dan pilih maksimal 2 jurusan (Pilihan 1 wajib, Pilihan 2 opsional dan tidak boleh sama dengan Pilihan 1).',
      '4. Unggah berkas persyaratan (format PDF/JPG/PNG, maksimal 5MB per file).',
      '5. Tunggu panitia memvalidasi berkas. Jika ada status REVISI, siswa dapat mengunggah ulang berkas yang diminta melalui tombol revisi di Dashboard Siswa.',
      '6. Setelah status berkas TERVERIFIKASI, siswa dapat mencetak/mengunduh Kartu Ujian PDF melalui Portal Siswa.',
      '7. Mengikuti ujian seleksi sesuai jadwal yang tertera di kartu ujian.',
      '8. Memantau hasil seleksi dan pengumuman kelulusan di menu Hasil Seleksi pada Portal Siswa.',
      '',
      'PERSYARATAN DOKUMEN (MAX 5MB PER FILE, PDF/JPG/PNG):',
      '- Wajib: Kartu Keluarga (KK), Akta Kelahiran, SKL / Ijazah SMP, Scan Rapor, Pas Foto 3x4 (latar merah), Scan KTP Ayah, Scan KTP Ibu, Surat SPTJM (bermaterai).',
      '- Opsional (jika memiliki): SK Pengurus OSIS, SK Kegiatan Pramuka, KIP, Piagam Prestasi.',
      '',
      'ARTI STATUS PENDAFTARAN:',
      '- BELUM_SUBMIT: Siswa baru membuat akun dan belum mengirimkan biodata/berkas pendaftaran.',
      '- MENUNGGU_VALIDASI: Berkas sudah dikirim dan sedang menunggu pemeriksaan panitia.',
      '- REVISI: Ada dokumen yang perlu diperbaiki/diunggah ulang sesuai catatan panitia.',
      '- TERVERIFIKASI: Seluruh dokumen telah disetujui panitia; siswa dapat mengunduh Kartu Ujian.',
      '- DITOLAK: Berkas pendaftaran ditolak oleh panitia karena tidak memenuhi persyaratan.',
      '',
      'ATURAN SELEKSI & PENILAIAN:',
      '- Nilai Akhir Seleksi = (Rata-rata Rapor Semester 1-5 x 40%) + (Rata-rata Nilai Ujian [Matematika, B. Indonesia, B. Inggris, Agama] x 60%).',
      '- Seleksi dilakukan 2 tahap: Tahap 1 menyeleksi berdasarkan Jurusan Pilihan 1 sesuai kuota; jika tidak lolos Pilihan 1 dan mengisi Pilihan 2, kandidat diseleksi pada Tahap 2 menggunakan sisa kuota Jurusan Pilihan 2.',
      '- Kontak Resmi Sekolah: Email smknsatusp@gmail.com | Telp/WA 0815-4117-9123 | Alamat: Mesuji, Lampung.',
    ].join('\n');
  }
}
