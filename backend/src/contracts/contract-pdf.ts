import type { Content } from 'pdfmake/interfaces';
import { PdfService, type PdfDocument } from '../pdf/pdf.service';
import type { ContractSummary } from './contract-rules';

const BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/** "2027-01-15" → "15 Januari 2027" */
export const tanggal = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${BULAN[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
export const rp = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

const METER: Record<string, string> = {
  TOKEN: 'token prabayar, dibeli sendiri oleh Penyewa',
  POSTPAID: 'pascabayar, dicatat dan ditagihkan setiap bulan',
  INCLUDED: 'sudah termasuk dalam sewa',
};

export interface ContractPdfData {
  number: string;
  issuedDate: string;
  tenant: {
    fullName: string;
    nik: string;
    phone: string;
    emergencyName: string | null;
    emergencyPhone: string | null;
  };
  property: {
    name: string;
    address: string;
    city: string;
    phone: string | null;
  };
  room: {
    number: string;
    floor: number;
    type: string;
    area: number;
    facilities: string[];
    meterType: string;
  };
  summary: ContractSummary;
  dueDay: number;
  lateFeePerDay: number;
  lateFeeGraceDays: number;
  lateFeeCap: number | null;
  checkInTime: string;
  checkOutTime: string;
  bank: { name: string; accountNo: string; accountName: string } | null;
}

/**
 * Isi PDF perjanjian sewa (S3-07.3).
 * DRAF: menunggu template resmi yang disetujui Owner (S3-07.2). Ubah teks pasal di sini.
 */
export function contractPdf(d: ContractPdfData): PdfDocument {
  const s = d.summary;
  const lateFee =
    `${rp(d.lateFeePerDay)} per hari keterlambatan` +
    (d.lateFeeGraceDays
      ? ` setelah masa tenggang ${d.lateFeeGraceDays} hari`
      : '') +
    (d.lateFeeCap ? `, paling banyak ${rp(d.lateFeeCap)} per tagihan` : '');
  const h = (text: string): Content => ({ text, style: 'h2' });
  const p = (text: string): Content => ({ text, margin: [0, 0, 0, 4] });

  const content: Content[] = [
    p(
      `Pada tanggal ${tanggal(d.issuedDate)}, yang bertanda tangan di bawah ini sepakat mengadakan perjanjian sewa kamar dengan ketentuan berikut.`,
    ),
    h('1. Para pihak'),
    PdfService.facts([
      [
        'Pengelola',
        `${d.property.name}, ${d.property.address}, ${d.property.city}`,
      ],
      ['Penyewa', d.tenant.fullName],
      ['NIK', d.tenant.nik],
      ['No. HP', d.tenant.phone],
      [
        'Kontak darurat',
        d.tenant.emergencyName
          ? `${d.tenant.emergencyName}${d.tenant.emergencyPhone ? ` · ${d.tenant.emergencyPhone}` : ''}`
          : '—',
      ],
    ]),
    h('2. Objek sewa'),
    PdfService.facts([
      [
        'Kamar',
        `${d.room.number} · Lantai ${d.room.floor} · ${d.room.type} · ${d.room.area} m²`,
      ],
      [
        'Fasilitas',
        d.room.facilities.length ? d.room.facilities.join(', ') : '—',
      ],
      ['Listrik', METER[d.room.meterType] ?? d.room.meterType],
    ]),
    h('3. Jangka waktu'),
    PdfService.facts([
      ['Durasi', `${s.months} bulan`],
      [
        'Mulai (check-in)',
        `${tanggal(s.startDate)}, mulai pukul ${d.checkInTime} WIB`,
      ],
      [
        'Berakhir (check-out)',
        `${tanggal(s.endDate)}, paling lambat pukul ${d.checkOutTime} WIB`,
      ],
    ]),
    h('4. Biaya'),
    PdfService.facts([
      ['Sewa bulanan', rp(s.monthlyRent)],
      ['Diskon bulan pertama', s.discount ? `- ${rp(s.discount)}` : '—'],
      ['Sewa bulan pertama', rp(s.firstMonthRent)],
      [
        s.depositCarried
          ? 'Deposit (dibawa dari kontrak sebelumnya)'
          : 'Deposit',
        rp(s.deposit),
      ],
      ['Booking fee (dipotong)', s.bookingFee ? `- ${rp(s.bookingFee)}` : '—'],
      ['Dibayar sebelum check-in', rp(s.payBeforeCheckIn)],
      ['Nilai kontrak', rp(s.contractValue)],
    ]),
    {
      ul: [
        `Sewa bulan berikutnya dibayar paling lambat tanggal ${d.dueDay} setiap bulan.`,
        `Keterlambatan pembayaran dikenakan denda ${lateFee}.`,
        'Harga sewa tetap selama masa kontrak; perubahan harga hanya berlaku untuk kontrak baru atau perpanjangan.',
        ...(d.bank
          ? [
              `Pembayaran transfer ke ${d.bank.name} ${d.bank.accountNo} a.n. ${d.bank.accountName}.`,
            ]
          : []),
      ],
      margin: [0, 8, 0, 0],
    },
    h('5. Deposit'),
    p(
      'Deposit dikembalikan setelah check-out, dikurangi biaya kerusakan di luar pemakaian wajar dan tagihan yang belum dibayar, berdasarkan berita acara pemeriksaan kamar.',
    ),
    h('6. Tata tertib'),
    {
      ol: [
        'Penyewa menjaga kebersihan, ketenangan, dan keamanan lingkungan kost.',
        'Tamu wajib melapor kepada pengelola dan tidak menginap tanpa izin.',
        'Dilarang membawa atau memakai narkoba, minuman keras, senjata, dan barang terlarang lainnya.',
        'Dilarang mengubah instalasi listrik, air, dan bangunan tanpa izin tertulis pengelola.',
        'Kerusakan akibat kelalaian Penyewa menjadi tanggung jawab Penyewa.',
        'Pelanggaran berat atau tunggakan berulang dapat mengakibatkan pemutusan perjanjian dan pencatatan dalam daftar hitam.',
      ],
    },
    h('7. Perpanjangan dan pengakhiran'),
    p(
      'Perpanjangan diajukan paling lambat 30 hari sebelum kontrak berakhir. Bila tidak diperpanjang, Penyewa mengosongkan kamar pada tanggal berakhir.',
    ),
    {
      margin: [0, 28, 0, 0],
      columns: [
        {
          stack: [
            { text: 'Penyewa', bold: true },
            { text: '\n\n\n\n' },
            { text: d.tenant.fullName },
          ],
          alignment: 'center',
        },
        {
          stack: [
            { text: `Pengelola · ${d.property.name}`, bold: true },
            { text: '\n\n\n\n' },
            { text: '(nama & tanda tangan)' },
          ],
          alignment: 'center',
        },
      ],
    },
    {
      text: 'Draf template — menunggu persetujuan Owner (S3-07.2).',
      style: 'muted',
      margin: [0, 24, 0, 0],
    },
  ];
  return {
    title: 'Perjanjian Sewa Kamar',
    subtitle: `No. ${d.number}`,
    content,
  };
}
