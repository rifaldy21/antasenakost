import type { Content } from 'pdfmake/interfaces';
import { rp, tanggal } from '../contracts/contract-pdf';
import { PDF_COLOR, PdfService, type PdfDocument } from '../pdf/pdf.service';
import { periodLabel } from './billing-rules';

export type ReceiptMethod = 'TRANSFER' | 'QRIS' | 'CASH' | 'DEPOSIT';

/** Bukti pembayaran yang dilampirkan di kuitansi (untuk audit). */
export interface ReceiptProof {
  fileName: string;
  contentType: string;
  uploadedAt: Date | null;
  /** Isi gambar (JPEG/PNG) untuk disematkan langsung. PDF digabung di belakang oleh PdfService. */
  image?: Buffer;
  /** missing = file tidak bisa diambil dari storage saat kuitansi dibuat. */
  kind: 'image' | 'pdf' | 'unsupported' | 'missing';
}

export interface ReceiptPdfData {
  receiptNo: string;
  invoiceNo: string;
  period: string;
  paidDate: string;
  method: ReceiptMethod;
  verifiedBy: string | null;
  /** Waktu bukti dikirim dan diverifikasi (jejak audit). */
  submittedAt?: Date | null;
  verifiedAt?: Date | null;
  tenant: string;
  room: string;
  property: {
    name: string;
    address: string;
    city: string;
    phone?: string | null;
  };
  proof?: ReceiptProof | null;
  lines: { description: string; amount: number }[];
  total: number;
}

/** "1550000" → "satu juta lima ratus lima puluh ribu rupiah" (terbilang). */
export function terbilang(n: number): string {
  const satuan = [
    '',
    'satu',
    'dua',
    'tiga',
    'empat',
    'lima',
    'enam',
    'tujuh',
    'delapan',
    'sembilan',
    'sepuluh',
    'sebelas',
  ];
  const t = (x: number): string => {
    if (x < 12) return satuan[x];
    if (x < 20) return `${t(x - 10)} belas`;
    if (x < 100) return `${t(Math.floor(x / 10))} puluh ${t(x % 10)}`;
    if (x < 200) return `seratus ${t(x - 100)}`;
    if (x < 1000) return `${t(Math.floor(x / 100))} ratus ${t(x % 100)}`;
    if (x < 2000) return `seribu ${t(x - 1000)}`;
    if (x < 1e6) return `${t(Math.floor(x / 1000))} ribu ${t(x % 1000)}`;
    if (x < 1e9) return `${t(Math.floor(x / 1e6))} juta ${t(x % 1e6)}`;
    return `${t(Math.floor(x / 1e9))} miliar ${t(x % 1e9)}`;
  };
  const words = n === 0 ? 'nol' : t(n);
  return `${words.replace(/\s+/g, ' ').trim()} rupiah`;
}

const METHOD_LABEL: Record<ReceiptMethod, string> = {
  TRANSFER: 'Transfer bank',
  QRIS: 'QRIS',
  CASH: 'Tunai',
  DEPOSIT: 'Dipotong dari deposit saat check-out',
};

/** "2026-12-08T02:15:00Z" → "8 Desember 2026, 09.15 WIB". */
export const waktuWib = (d: Date) => {
  const local = new Date(d.getTime() + 7 * 3_600_000).toISOString();
  return `${tanggal(local.slice(0, 10))}, ${local.slice(11, 13)}.${local.slice(14, 16)} WIB`;
};

/** Kuitansi pembayaran invoice (S4-06, FR-M7-12), dengan lampiran bukti bayar untuk audit. */
export function receiptPdf(d: ReceiptPdfData): PdfDocument {
  const proof = d.proof ?? null;
  const summary: Content = {
    columns: [
      {
        width: '*',
        stack: [
          PdfService.facts(
            [
              ['Telah terima dari', d.tenant],
              ['Kamar', `${d.room} · ${d.property.name}`],
              ['Untuk pembayaran', `Invoice ${d.invoiceNo}`],
              ['Periode', periodLabel(d.period)],
              ['Tanggal lunas', tanggal(d.paidDate)],
            ],
            110,
          ),
        ],
      },
      {
        width: 170,
        table: {
          widths: ['*'],
          body: [
            [
              {
                stack: [
                  {
                    text: 'TOTAL DIBAYAR',
                    fontSize: 8,
                    bold: true,
                    characterSpacing: 1,
                    color: PDF_COLOR.muted,
                  },
                  {
                    text: rp(d.total),
                    fontSize: 17,
                    bold: true,
                    color: PDF_COLOR.wood,
                    margin: [0, 4, 0, 6],
                  },
                  {
                    table: {
                      body: [
                        [
                          {
                            text: 'LUNAS',
                            bold: true,
                            fontSize: 9,
                            color: '#ffffff',
                            fillColor: PDF_COLOR.green,
                            characterSpacing: 1.5,
                            margin: [6, 1, 6, 1],
                          },
                        ],
                      ],
                    },
                    layout: 'noBorders',
                  },
                  {
                    text: METHOD_LABEL[d.method],
                    fontSize: 8.5,
                    color: PDF_COLOR.muted,
                    margin: [0, 6, 0, 0],
                  },
                ],
                alignment: 'center',
                fillColor: PDF_COLOR.cream,
                margin: [6, 10, 6, 10],
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 1,
          vLineWidth: () => 1,
          hLineColor: () => PDF_COLOR.woodLight,
          vLineColor: () => PDF_COLOR.woodLight,
        },
      },
    ],
    columnGap: 14,
  };

  const lines = PdfService.dataTable({
    head: ['No', 'Uraian', 'Jumlah'],
    widths: [24, '*', 110],
    align: ['center', 'left', 'right'],
    rows: d.lines.map((l, i) => [
      String(i + 1),
      l.description,
      l.amount < 0 ? `- ${rp(-l.amount)}` : rp(l.amount),
    ]),
    total: ['', 'Total dibayar', rp(d.total)],
  });

  const proofRef = proof
    ? `${proof.fileName} (lihat Lampiran 1)`
    : d.method === 'CASH'
      ? 'Tidak ada (pembayaran tunai)'
      : d.method === 'DEPOSIT'
        ? 'Tidak ada (dipotong dari deposit)'
        : 'Tidak tersedia';
  const audit = PdfService.facts(
    [
      ['Metode', METHOD_LABEL[d.method]],
      ['Bukti dikirim', d.submittedAt ? waktuWib(d.submittedAt) : '—'],
      ['Diverifikasi oleh', d.verifiedBy ?? '—'],
      ['Waktu verifikasi', d.verifiedAt ? waktuWib(d.verifiedAt) : '—'],
      ['Bukti pembayaran', proofRef],
    ],
    110,
  );

  const signature: Content = {
    unbreakable: true,
    margin: [0, 26, 0, 0],
    columns: [
      { width: '*', text: '' },
      {
        width: 200,
        alignment: 'center',
        stack: [
          { text: `${d.property.city}, ${tanggal(d.paidDate)}` },
          { text: 'Penerima,', margin: [0, 2, 0, 44] },
          {
            text: d.verifiedBy ?? '(petugas)',
            bold: true,
            decoration: 'underline',
          },
          { text: d.property.name, style: 'muted' },
        ],
      },
    ],
  };

  const content: Content[] = [
    summary,
    { text: 'Rincian pembayaran', style: 'h2' },
    lines,
    {
      margin: [0, 8, 0, 0],
      stack: [
        PdfService.note({
          text: [
            { text: 'Terbilang: ', bold: true },
            { text: capitalize(terbilang(d.total)), italics: true },
          ],
        }),
      ],
    },
    { text: 'Jejak audit pembayaran', style: 'h2' },
    audit,
    signature,
    {
      text: 'Kuitansi ini dibuat oleh sistem dan sah tanpa tanda tangan basah. Keaslian dapat dicek dengan nomor kuitansi di sistem Antasena Smart Kost.',
      style: 'muted',
      margin: [0, 22, 0, 0],
    },
    ...(proof ? proofAttachment(d, proof) : []),
  ];
  return {
    title: 'Kuitansi Pembayaran',
    subtitle: `No. ${d.receiptNo}`,
    letterhead: d.property,
    meta: [
      ['No. kuitansi', d.receiptNo],
      ['No. invoice', d.invoiceNo],
    ],
    content,
  };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Halaman lampiran bukti pembayaran (S4-06): gambar disematkan, PDF digabung di belakang. */
function proofAttachment(d: ReceiptPdfData, proof: ReceiptProof): Content[] {
  const info = PdfService.facts(
    [
      ['Untuk kuitansi', `${d.receiptNo} · invoice ${d.invoiceNo}`],
      ['Penyewa / kamar', `${d.tenant} · kamar ${d.room}`],
      ['Nama file', proof.fileName],
      ['Diunggah', proof.uploadedAt ? waktuWib(proof.uploadedAt) : '—'],
    ],
    110,
  );
  const body: Content =
    proof.kind === 'image' && proof.image
      ? {
          table: {
            widths: ['*'],
            body: [
              [
                {
                  image: `data:${proof.contentType};base64,${proof.image.toString('base64')}`,
                  fit: [480, 520],
                  alignment: 'center',
                  margin: [0, 8, 0, 8],
                },
              ],
            ],
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => PDF_COLOR.line,
            vLineColor: () => PDF_COLOR.line,
          },
          margin: [0, 12, 0, 0],
        }
      : PdfService.note(
          {
            text:
              proof.kind === 'pdf'
                ? 'Bukti pembayaran berupa PDF. Halaman asli dilampirkan tepat setelah halaman ini.'
                : proof.kind === 'missing'
                  ? 'File bukti tidak dapat diambil dari penyimpanan saat kuitansi dibuat. Unduh ulang kuitansi, atau buka bukti dari halaman tagihan.'
                  : `Format bukti (${proof.contentType}) tidak dapat ditampilkan di PDF. File asli tetap tersimpan di sistem dan bisa dibuka dari halaman tagihan.`,
          },
          PDF_COLOR.zebra,
        );
  return [
    {
      text: 'LAMPIRAN 1 · BUKTI PEMBAYARAN',
      pageBreak: 'before',
      bold: true,
      fontSize: 12,
      color: PDF_COLOR.wood,
      margin: [0, 0, 0, 8],
    },
    info,
    { ...(body as object), margin: [0, 12, 0, 0] } as Content,
  ];
}
