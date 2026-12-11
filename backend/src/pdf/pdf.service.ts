import { Global, Injectable, Module } from '@nestjs/common';
import PdfPrinter from 'pdfmake';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';

/** Font standar PDF (tanpa file font): cukup untuk teks Latin/Bahasa Indonesia. */
const printer = new PdfPrinter({
  Helvetica: {
    normal: 'Helvetica',
    bold: 'Helvetica-Bold',
    italics: 'Helvetica-Oblique',
    bolditalics: 'Helvetica-BoldOblique',
  },
});

export const BRAND = 'Antasena Smart Kost';
const WOOD = '#5e3820';

export interface PdfDocument {
  /** Judul di kop dan metadata PDF, mis. "Perjanjian Sewa Kamar". */
  title: string;
  /** Baris kecil di bawah judul, mis. nomor dokumen. */
  subtitle?: string;
  content: Content[];
}

/**
 * Layanan PDF bersama (S3-07.1): kontrak, kuitansi (S4), berita acara check-in/out (S5).
 * Memakai pdfmake (JavaScript murni, tanpa browser headless) agar ringan di server.
 */
@Injectable()
export class PdfService {
  render(doc: PdfDocument): Promise<Buffer> {
    const def: TDocumentDefinitions = {
      info: { title: doc.title, author: BRAND, creator: BRAND },
      pageSize: 'A4',
      pageMargins: [48, 72, 48, 56],
      defaultStyle: { font: 'Helvetica', fontSize: 10, lineHeight: 1.25 },
      header: {
        margin: [48, 28, 48, 0],
        columns: [
          { text: BRAND, bold: true, color: WOOD, fontSize: 12 },
          {
            text: doc.subtitle ?? '',
            alignment: 'right',
            fontSize: 8,
            color: '#666666',
          },
        ],
      },
      footer: (page, pages) => ({
        margin: [48, 16, 48, 0],
        columns: [
          { text: doc.title, fontSize: 8, color: '#666666' },
          {
            text: `Halaman ${page} dari ${pages}`,
            alignment: 'right',
            fontSize: 8,
            color: '#666666',
          },
        ],
      }),
      content: [
        {
          text: doc.title.toUpperCase(),
          alignment: 'center',
          bold: true,
          fontSize: 14,
          margin: [0, 0, 0, 2],
        },
        ...(doc.subtitle
          ? [
              {
                text: doc.subtitle,
                alignment: 'center' as const,
                fontSize: 9,
                margin: [0, 0, 0, 14] as [number, number, number, number],
              },
            ]
          : []),
        ...doc.content,
      ],
      styles: {
        h2: { bold: true, fontSize: 11, margin: [0, 12, 0, 6], color: WOOD },
        muted: { color: '#666666', fontSize: 9 },
      },
    };
    const pdf = printer.createPdfKitDocument(def);
    return new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      pdf.on('data', (c: Buffer) => chunks.push(c));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', reject);
      pdf.end();
    });
  }

  /** Tabel dua kolom label/nilai. */
  static facts(rows: [string, string][]): Content {
    return {
      table: {
        widths: [150, '*'],
        body: rows.map(([k, v]) => [
          { text: k, color: '#444444' },
          { text: v, bold: false },
        ]),
      },
      layout: {
        hLineWidth: (i, node) =>
          i === 0 || i === node.table.body.length ? 0 : 0.5,
        vLineWidth: () => 0,
        hLineColor: () => '#dddddd',
        paddingLeft: () => 0,
      },
    };
  }
}

@Global()
@Module({ providers: [PdfService], exports: [PdfService] })
export class PdfModule {}
