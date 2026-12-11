import type { Content } from 'pdfmake/interfaces';
import { rp, tanggal } from '../contracts/contract-pdf';
import { PdfService, type PdfDocument } from '../pdf/pdf.service';
import { periodLabel } from './billing-rules';

export interface ReceiptPdfData {
  receiptNo: string;
  invoiceNo: string;
  period: string;
  paidDate: string;
  method: 'TRANSFER' | 'CASH' | 'DEPOSIT';
  verifiedBy: string | null;
  tenant: string;
  room: string;
  property: { name: string; address: string; city: string };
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

/** Kuitansi pembayaran invoice (S4-06, FR-M7-12). */
export function receiptPdf(d: ReceiptPdfData): PdfDocument {
  const content: Content[] = [
    PdfService.facts([
      ['Telah terima dari', d.tenant],
      ['Kamar', `${d.room} · ${d.property.name}`],
      ['Untuk pembayaran', `Invoice ${d.invoiceNo} · ${periodLabel(d.period)}`],
      ['Tanggal bayar', tanggal(d.paidDate)],
      [
        'Metode',
        d.method === 'CASH'
          ? 'Tunai'
          : d.method === 'DEPOSIT'
            ? 'Dipotong dari deposit saat check-out'
            : 'Transfer (bukti diverifikasi)',
      ],
    ]),
    { text: 'Rincian', style: 'h2' },
    {
      table: {
        widths: ['*', 120],
        body: [
          ...d.lines.map((l) => [
            { text: l.description },
            {
              text: l.amount < 0 ? `- ${rp(-l.amount)}` : rp(l.amount),
              alignment: 'right' as const,
            },
          ]),
          [
            { text: 'Total dibayar', bold: true },
            { text: rp(d.total), bold: true, alignment: 'right' as const },
          ],
        ],
      },
      layout: 'lightHorizontalLines',
    },
    {
      text: `Terbilang: ${terbilang(d.total)}`,
      italics: true,
      margin: [0, 8, 0, 0],
    },
    {
      margin: [0, 36, 0, 0],
      columns: [
        { text: '' },
        {
          stack: [
            { text: `${d.property.city}, ${tanggal(d.paidDate)}` },
            { text: 'Penerima,', margin: [0, 2, 0, 0] },
            { text: '\n\n\n' },
            { text: d.verifiedBy ?? '(petugas)', bold: true },
            { text: d.property.name, style: 'muted' },
          ],
          alignment: 'center',
        },
      ],
    },
    {
      text: `${d.property.name} · ${d.property.address}, ${d.property.city}. Kuitansi ini dibuat oleh sistem dan sah tanpa cap.`,
      style: 'muted',
      margin: [0, 28, 0, 0],
    },
  ];
  return {
    title: 'Kuitansi Pembayaran',
    subtitle: `No. ${d.receiptNo}`,
    content,
  };
}
