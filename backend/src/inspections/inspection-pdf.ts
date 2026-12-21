import type { Content } from 'pdfmake/interfaces';
import type { InspectionType, ItemCondition } from '@prisma/client';
import { rp, tanggal } from '../contracts/contract-pdf';
import { jakartaDate } from '../common/time/jakarta';
import { PdfService, type PdfDocument } from '../pdf/pdf.service';
import { CONDITION_LABEL } from './inspection-rules';

export interface InspectionPdfData {
  type: InspectionType;
  contractNumber: string;
  doneAt: Date;
  doneBy: string;
  tenant: string;
  room: string;
  property: {
    name: string;
    address: string;
    city: string;
    phone?: string | null;
  };
  items: {
    name: string;
    condition: ItemCondition;
    damageCost: number;
    note: string | null;
  }[];
  note: string | null;
  photoCount: number;
  photos: { bytes: Buffer; contentType: string }[];
  settlement: {
    deposit: number;
    damageTotal: number;
    arrearsTotal: number;
    creditTotal: number;
    refundAmount: number;
  } | null;
}

const time = (d: Date) =>
  new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);

/** Berita acara serah terima kamar (S5-03, FR-M6-05). */
export function inspectionPdf(d: InspectionPdfData): PdfDocument {
  const checkout = d.type === 'CHECKOUT';
  const date = jakartaDate(d.doneAt);
  const content: Content[] = [
    {
      text: `Pada ${tanggal(date)} pukul ${time(d.doneAt)} WIB telah dilakukan pemeriksaan kamar saat ${checkout ? 'check-out' : 'check-in'} dengan hasil sebagai berikut.`,
      margin: [0, 0, 0, 8],
    },
    PdfService.facts([
      ['Kontrak', d.contractNumber],
      ['Penyewa', d.tenant],
      ['Kamar', `${d.room} · ${d.property.name}`],
      ['Petugas', d.doneBy],
    ]),
    { text: 'Kondisi kamar', style: 'h2' },
    {
      table: {
        headerRows: 1,
        widths: checkout ? ['*', 90, 90, '*'] : ['*', 100, '*'],
        body: [
          [
            { text: 'Item', bold: true },
            { text: 'Kondisi', bold: true },
            ...(checkout
              ? [
                  {
                    text: 'Biaya kerusakan',
                    bold: true,
                    alignment: 'right' as const,
                  },
                ]
              : []),
            { text: 'Catatan', bold: true },
          ],
          ...d.items.map((i) => [
            { text: i.name },
            {
              text: CONDITION_LABEL[i.condition],
              color: i.condition === 'GOOD' ? '#166534' : '#991b1b',
            },
            ...(checkout
              ? [
                  {
                    text: i.damageCost ? rp(i.damageCost) : '-',
                    alignment: 'right' as const,
                  },
                ]
              : []),
            { text: i.note ?? '' },
          ]),
        ],
      },
      layout: 'lightHorizontalLines',
    },
  ];
  if (d.note)
    content.push({ text: `Catatan: ${d.note}`, margin: [0, 8, 0, 0] });
  if (checkout && d.settlement) {
    const s = d.settlement;
    content.push(
      { text: 'Penyelesaian deposit', style: 'h2' },
      PdfService.facts([
        ['Deposit', rp(s.deposit)],
        ['Biaya kerusakan', s.damageTotal ? `- ${rp(s.damageTotal)}` : '-'],
        ['Tunggakan invoice', s.arrearsTotal ? `- ${rp(s.arrearsTotal)}` : '-'],
        ...(s.creditTotal
          ? ([['Credit note', rp(s.creditTotal)]] as [string, string][])
          : []),
        [
          s.refundAmount >= 0
            ? 'Dikembalikan ke penyewa'
            : 'Kekurangan (ditagihkan)',
          rp(Math.abs(s.refundAmount)),
        ],
      ]),
    );
  }
  content.push({
    text: `Foto kondisi kamar (${d.photoCount})`,
    style: 'h2',
  });
  if (d.photos.length) {
    const rows: Content[][] = [];
    for (let i = 0; i < d.photos.length; i += 3)
      rows.push(
        [0, 1, 2].map((k) => {
          const p = d.photos[i + k];
          return p
            ? {
                image: `data:${p.contentType};base64,${p.bytes.toString('base64')}`,
                fit: [150, 150],
                margin: [0, 0, 0, 6],
              }
            : { text: '' };
        }),
      );
    content.push({
      table: { widths: ['*', '*', '*'], body: rows },
      layout: 'noBorders',
    });
  } else {
    content.push({
      text: d.photoCount
        ? 'Foto tersimpan di sistem dan dapat dibuka dari aplikasi.'
        : 'Tidak ada foto.',
      style: 'muted',
    });
  }
  if (d.photoCount > d.photos.length && d.photos.length)
    content.push({
      text: `${d.photoCount - d.photos.length} foto lain tersimpan di sistem.`,
      style: 'muted',
    });
  content.push({
    margin: [0, 28, 0, 0],
    columns: [
      {
        stack: [
          { text: 'Penyewa', bold: true },
          { text: '\n\n\n' },
          { text: d.tenant },
        ],
        alignment: 'center',
      },
      {
        stack: [
          { text: `Petugas · ${d.property.name}`, bold: true },
          { text: '\n\n\n' },
          { text: d.doneBy },
        ],
        alignment: 'center',
      },
    ],
  });
  return {
    title: checkout ? 'Berita Acara Check-out' : 'Berita Acara Check-in',
    subtitle: `Kontrak ${d.contractNumber}`,
    letterhead: d.property,
    meta: [
      ['No. kontrak', d.contractNumber],
      ['Tanggal', tanggal(jakartaDate(d.doneAt))],
    ],
    content,
  };
}
