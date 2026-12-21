import type { Content } from 'pdfmake/interfaces';
import { PDF_COLOR, PdfService, type PdfDocument } from '../pdf/pdf.service';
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
  let pasal = 0;
  const h = (title: string): Content => ({
    text: [
      { text: `PASAL ${++pasal}`, color: PDF_COLOR.woodLight, fontSize: 8.5 },
      { text: `   ${title.toUpperCase()}`, characterSpacing: 0.4 },
    ],
    style: 'h2',
  });
  const p = (text: string): Content => ({
    text,
    alignment: 'justify',
    margin: [0, 0, 0, 4],
  });
  const party = (role: string, name: string, rows: [string, string][]) =>
    ({
      table: {
        widths: ['*'],
        body: [
          [
            {
              stack: [
                {
                  text: role.toUpperCase(),
                  fontSize: 7.5,
                  bold: true,
                  characterSpacing: 1,
                  color: PDF_COLOR.woodLight,
                },
                { text: name, bold: true, fontSize: 11, margin: [0, 2, 0, 6] },
                ...rows.map(([k, v]) => ({
                  text: [
                    { text: `${k}: `, color: PDF_COLOR.muted },
                    { text: v },
                  ],
                  fontSize: 8.5,
                  margin: [0, 0, 0, 2],
                })),
              ],
              fillColor: PDF_COLOR.zebra,
              margin: [6, 6, 6, 6],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: () => 0.6,
        hLineColor: () => PDF_COLOR.line,
        vLineColor: () => PDF_COLOR.line,
      },
    }) as Content;
  const money = (label: string, value: string, strong = false) =>
    strong
      ? [
          { text: label, bold: true, fillColor: PDF_COLOR.cream },
          {
            text: value,
            bold: true,
            alignment: 'right' as const,
            fillColor: PDF_COLOR.cream,
          },
        ]
      : [label, { text: value, alignment: 'right' as const }];

  const content: Content[] = [
    p(
      `Pada hari ini, ${tanggal(d.issuedDate)}, yang bertanda tangan di bawah ini sepakat mengadakan perjanjian sewa kamar (selanjutnya disebut "Perjanjian") dengan ketentuan sebagai berikut.`,
    ),
    h('Para pihak'),
    {
      columns: [
        party('Pihak pertama · Pengelola', d.property.name, [
          ['Alamat', `${d.property.address}, ${d.property.city}`],
          ...(d.property.phone
            ? ([['Telp/WA', d.property.phone]] as [string, string][])
            : []),
        ]),
        party('Pihak kedua · Penyewa', d.tenant.fullName, [
          ['NIK', d.tenant.nik],
          ['No. HP', d.tenant.phone],
          [
            'Kontak darurat',
            d.tenant.emergencyName
              ? `${d.tenant.emergencyName}${d.tenant.emergencyPhone ? ` · ${d.tenant.emergencyPhone}` : ''}`
              : '—',
          ],
        ]),
      ],
      columnGap: 12,
    },
    h('Objek sewa'),
    PdfService.facts([
      [
        'Kamar',
        `No. ${d.room.number} · Lantai ${d.room.floor} · Tipe ${d.room.type} · ${d.room.area} m²`,
      ],
      [
        'Fasilitas kamar',
        d.room.facilities.length ? d.room.facilities.join(', ') : '—',
      ],
      ['Listrik', METER[d.room.meterType] ?? d.room.meterType],
    ]),
    h('Jangka waktu'),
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
    h('Biaya sewa dan pembayaran'),
    PdfService.dataTable({
      head: ['Komponen', 'Jumlah'],
      widths: ['*', 130],
      align: ['left', 'right'],
      rows: [
        money('Sewa bulanan', rp(s.monthlyRent)),
        money('Diskon bulan pertama', s.discount ? `- ${rp(s.discount)}` : '—'),
        money('Sewa bulan pertama', rp(s.firstMonthRent)),
        money(
          s.depositCarried
            ? 'Deposit (dibawa dari kontrak sebelumnya)'
            : 'Deposit',
          rp(s.deposit),
        ),
        money(
          'Booking fee (mengurangi pembayaran awal)',
          s.bookingFee ? `- ${rp(s.bookingFee)}` : '—',
        ),
        money('Dibayar sebelum check-in', rp(s.payBeforeCheckIn), true),
      ],
      total: ['Nilai kontrak (sewa selama masa kontrak)', rp(s.contractValue)],
    }),
    {
      ol: [
        `Sewa bulan berikutnya dibayar paling lambat tanggal ${d.dueDay} setiap bulan.`,
        `Keterlambatan pembayaran dikenakan denda ${lateFee}.`,
        'Harga sewa tetap selama masa kontrak; perubahan harga hanya berlaku untuk kontrak baru atau perpanjangan.',
        d.bank
          ? `Pembayaran melalui transfer ke ${d.bank.name} ${d.bank.accountNo} a.n. ${d.bank.accountName}, atau QRIS pengelola bila tersedia di portal penghuni.`
          : 'Instruksi pembayaran tersedia di portal penghuni.',
      ],
      margin: [0, 8, 0, 0],
    },
    h('Deposit'),
    p(
      'Deposit dikembalikan setelah check-out, dikurangi biaya kerusakan di luar pemakaian wajar dan tagihan yang belum dibayar, berdasarkan berita acara pemeriksaan kamar yang ditandatangani kedua pihak.',
    ),
    h('Tata tertib'),
    {
      ol: [
        'Penyewa menjaga kebersihan, ketenangan, dan keamanan lingkungan kost.',
        'Tamu wajib melapor kepada pengelola dan tidak menginap tanpa izin.',
        'Dilarang membawa atau memakai narkoba, minuman keras, senjata, dan barang terlarang lainnya.',
        'Dilarang mengubah instalasi listrik, air, dan bangunan tanpa izin tertulis pengelola.',
        'Kerusakan akibat kelalaian Penyewa menjadi tanggung jawab Penyewa.',
        'Pelanggaran berat atau tunggakan berulang dapat mengakibatkan pemutusan perjanjian dan pencatatan dalam daftar hitam.',
      ],
      margin: [0, 0, 0, 4],
    },
    h('Perpanjangan dan pengakhiran'),
    p(
      'Perpanjangan diajukan paling lambat 30 hari sebelum Perjanjian berakhir. Bila tidak diperpanjang, Penyewa mengosongkan kamar pada tanggal berakhir.',
    ),
    h('Penutup'),
    p(
      'Perjanjian ini dibuat dalam rangkap dua, masing-masing mempunyai kekuatan hukum yang sama, dan ditandatangani oleh kedua pihak dalam keadaan sadar tanpa paksaan.',
    ),
    {
      unbreakable: true,
      margin: [0, 18, 0, 0],
      stack: [
        {
          text: `${d.property.city}, ${tanggal(d.issuedDate)}`,
          alignment: 'right',
          margin: [0, 0, 0, 10],
        },
        {
          columns: [
            {
              alignment: 'center',
              stack: [
                { text: 'Pihak pertama', style: 'muted' },
                { text: 'Pengelola', bold: true, margin: [0, 0, 0, 56] },
                { text: '(............................................)' },
                { text: d.property.name, style: 'muted' },
              ],
            },
            {
              alignment: 'center',
              stack: [
                { text: 'Pihak kedua', style: 'muted' },
                { text: 'Penyewa', bold: true, margin: [0, 0, 0, 8] },
                {
                  table: {
                    widths: [62],
                    heights: [40],
                    body: [
                      [
                        {
                          text: 'Meterai\nRp10.000',
                          fontSize: 7,
                          color: PDF_COLOR.muted,
                          alignment: 'center',
                          margin: [0, 10, 0, 0],
                        },
                      ],
                    ],
                  },
                  layout: {
                    hLineStyle: () => ({ dash: { length: 2 } }),
                    vLineStyle: () => ({ dash: { length: 2 } }),
                    hLineColor: () => PDF_COLOR.muted,
                    vLineColor: () => PDF_COLOR.muted,
                  },
                  margin: [0, 0, 0, 8],
                  alignment: 'center',
                },
                {
                  text: d.tenant.fullName,
                  bold: true,
                  decoration: 'underline',
                },
                { text: `NIK ${d.tenant.nik}`, style: 'muted' },
              ],
            },
          ],
        },
      ],
    },
    {
      text: 'Draf template — menunggu persetujuan Owner (S3-07.2).',
      style: 'muted',
      italics: true,
      margin: [0, 22, 0, 0],
    },
  ];
  return {
    title: 'Perjanjian Sewa Kamar',
    subtitle: `No. ${d.number}`,
    letterhead: d.property,
    meta: [
      ['No. kontrak', d.number],
      ['Tanggal', tanggal(d.issuedDate)],
    ],
    content,
  };
}
