import { Global, Injectable, Module } from '@nestjs/common';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import PdfPrinter from 'pdfmake';
import type {
  Alignment,
  Content,
  TableCell,
  TDocumentDefinitions,
} from 'pdfmake/interfaces';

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
/** Palet dokumen: cokelat kayu (merek), krem untuk latar label/header ringan. */
export const PDF_COLOR = {
  wood: '#5e3820',
  woodLight: '#8a5a36',
  cream: '#f6efe6',
  zebra: '#fbf8f4',
  line: '#e2d6c8',
  ink: '#2b211b',
  muted: '#6f655d',
  green: '#1f7a4d',
  red: '#b42318',
} as const;

const MARGIN_X = 48;

export interface PdfLetterhead {
  /** Nama properti, mis. "Kost Living Antasena Bogor". */
  name: string;
  address?: string;
  city?: string;
  phone?: string | null;
}

export interface PdfDocument {
  /** Judul dokumen dan metadata PDF, mis. "Perjanjian Sewa Kamar". */
  title: string;
  /** Baris di bawah judul, mis. nomor dokumen. */
  subtitle?: string;
  /** Kop surat properti; tanpa ini kop hanya berisi nama merek. */
  letterhead?: PdfLetterhead;
  /** Info kecil di kanan kop, mis. [["Tanggal", "8 Desember 2026"]]. */
  meta?: [string, string][];
  orientation?: 'portrait' | 'landscape';
  content: Content[];
}

export interface RenderOptions {
  /** PDF lain yang digabung di belakang dokumen (mis. bukti transfer berupa PDF). */
  appendPdfs?: Buffer[];
}

type Cell = TableCell;
type Margin = [number, number, number, number];

/**
 * Layanan PDF bersama (S3-07.1): kontrak, kuitansi (S4), berita acara check-in/out (S5), laporan (S6).
 * pdfmake (JavaScript murni, tanpa browser headless) untuk tata letak; pdf-lib untuk menggabung lampiran
 * PDF dan menulis nomor halaman setelah penggabungan.
 */
@Injectable()
export class PdfService {
  async render(doc: PdfDocument, opts: RenderOptions = {}): Promise<Buffer> {
    const landscape = doc.orientation === 'landscape';
    const def: TDocumentDefinitions = {
      info: { title: doc.title, author: BRAND, creator: BRAND },
      pageSize: 'A4',
      pageOrientation: landscape ? 'landscape' : 'portrait',
      pageMargins: [MARGIN_X, 56, MARGIN_X, 56],
      defaultStyle: {
        font: 'Helvetica',
        fontSize: 9.5,
        lineHeight: 1.3,
        color: PDF_COLOR.ink,
      },
      // Halaman 1 memakai kop penuh; halaman berikutnya cukup baris ringkas.
      header: (page) =>
        page === 1
          ? null
          : {
              margin: [MARGIN_X, 24, MARGIN_X, 0],
              columns: [
                {
                  text: doc.letterhead?.name ?? BRAND,
                  bold: true,
                  color: PDF_COLOR.wood,
                  fontSize: 9,
                },
                {
                  text: [doc.title, doc.subtitle].filter(Boolean).join(' · '),
                  alignment: 'right',
                  fontSize: 8,
                  color: PDF_COLOR.muted,
                },
              ],
            },
      // Nomor halaman ditulis belakangan (pdf-lib) agar lampiran PDF ikut terhitung.
      footer: () => ({
        margin: [MARGIN_X, 18, MARGIN_X, 0],
        text: `${BRAND} · ${doc.title}`,
        fontSize: 7.5,
        color: PDF_COLOR.muted,
      }),
      content: [
        PdfService.letterhead(doc, landscape),
        {
          text: doc.title.toUpperCase(),
          alignment: 'center',
          bold: true,
          fontSize: 14,
          characterSpacing: 0.6,
          color: PDF_COLOR.wood,
          margin: [0, 14, 0, 2],
        },
        ...(doc.subtitle
          ? [
              {
                text: doc.subtitle,
                alignment: 'center' as const,
                fontSize: 9,
                color: PDF_COLOR.muted,
                margin: [0, 0, 0, 14] as Margin,
              },
            ]
          : [{ text: '', margin: [0, 0, 0, 10] as Margin }]),
        ...doc.content,
      ],
      styles: {
        h2: {
          bold: true,
          fontSize: 10.5,
          margin: [0, 14, 0, 6],
          color: PDF_COLOR.wood,
        },
        muted: { color: PDF_COLOR.muted, fontSize: 8.5 },
        small: { fontSize: 8.5 },
      },
    };
    const main = await this.toBuffer(def);
    return PdfService.finalize(main, opts.appendPdfs ?? []);
  }

  private toBuffer(def: TDocumentDefinitions): Promise<Buffer> {
    const pdf = printer.createPdfKitDocument(def);
    return new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      pdf.on('data', (c: Buffer) => chunks.push(c));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', reject);
      pdf.end();
    });
  }

  /** Gabung lampiran PDF lalu tulis "Halaman x dari y" di setiap halaman. */
  private static async finalize(main: Buffer, appendPdfs: Buffer[]) {
    const out = await PDFDocument.load(main);
    for (const extra of appendPdfs) {
      try {
        const src = await PDFDocument.load(extra, { ignoreEncryption: true });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
      } catch {
        // Lampiran rusak/terenkripsi: halaman pengantar lampiran sudah menjelaskan file aslinya.
      }
    }
    const font = await out.embedFont(StandardFonts.Helvetica);
    const pages = out.getPages();
    const color = rgb(0x6f / 255, 0x65 / 255, 0x5d / 255);
    pages.forEach((page, i) => {
      const label = `Halaman ${i + 1} dari ${pages.length}`;
      const size = 7.5;
      const { width } = page.getSize();
      page.drawText(label, {
        x: width - MARGIN_X - font.widthOfTextAtSize(label, size),
        y: 32,
        size,
        font,
        color,
      });
    });
    return Buffer.from(await out.save());
  }

  /** Kop surat: merek + properti di kiri, info dokumen di kanan, lalu garis ganda. */
  private static letterhead(doc: PdfDocument, landscape: boolean): Content {
    const lh = doc.letterhead;
    const width = (landscape ? 842 : 595) - MARGIN_X * 2;
    const address = lh
      ? [lh.address, lh.city].filter(Boolean).join(', ')
      : 'Sistem manajemen kost';
    return {
      stack: [
        {
          columns: [
            {
              width: '*',
              stack: [
                {
                  text: BRAND.toUpperCase(),
                  bold: true,
                  fontSize: 8,
                  characterSpacing: 1.2,
                  color: PDF_COLOR.woodLight,
                },
                {
                  text: lh?.name ?? BRAND,
                  bold: true,
                  fontSize: 15,
                  color: PDF_COLOR.wood,
                  margin: [0, 2, 0, 2],
                },
                { text: address, fontSize: 8.5, color: PDF_COLOR.muted },
                ...(lh?.phone
                  ? [
                      {
                        text: `Telp/WA ${lh.phone}`,
                        fontSize: 8.5,
                        color: PDF_COLOR.muted,
                      },
                    ]
                  : []),
              ],
            },
            ...(doc.meta?.length
              ? [
                  {
                    width: 'auto' as const,
                    table: {
                      body: doc.meta.map(([k, v]) => [
                        {
                          text: k,
                          fontSize: 8,
                          color: PDF_COLOR.muted,
                          alignment: 'right' as const,
                        },
                        {
                          text: v,
                          fontSize: 8.5,
                          bold: true,
                          alignment: 'right' as const,
                        },
                      ]),
                    },
                    layout: 'noBorders',
                    margin: [0, 6, 0, 0] as Margin,
                  },
                ]
              : []),
          ],
        },
        {
          canvas: [
            {
              type: 'line',
              x1: 0,
              y1: 0,
              x2: width,
              y2: 0,
              lineWidth: 2,
              lineColor: PDF_COLOR.wood,
            },
            {
              type: 'line',
              x1: 0,
              y1: 3.5,
              x2: width,
              y2: 3.5,
              lineWidth: 0.5,
              lineColor: PDF_COLOR.woodLight,
            },
          ],
          margin: [0, 10, 0, 0],
        },
      ],
    };
  }

  /** Tabel dua kolom label/nilai dengan kolom label berlatar krem. */
  static facts(rows: [string, string][], labelWidth = 140): Content {
    return {
      table: {
        widths: [labelWidth, '*'],
        body: rows.map(([k, v]) => [
          { text: k, color: PDF_COLOR.muted, fillColor: PDF_COLOR.cream },
          { text: v },
        ]),
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => PDF_COLOR.line,
        vLineColor: () => PDF_COLOR.line,
        paddingLeft: () => 7,
        paddingRight: () => 7,
        paddingTop: () => 4,
        paddingBottom: () => 4,
      },
    };
  }

  /**
   * Tabel data: header berwarna kayu, baris zebra, baris total tebal berlatar krem, header diulang
   * di setiap halaman.
   */
  static dataTable(opts: {
    head: string[];
    rows: (string | Cell)[][];
    total?: (string | Cell)[];
    widths?: (string | number)[];
    align?: Alignment[];
    fontSize?: number;
  }): Content {
    const align = (i: number) => opts.align?.[i] ?? 'left';
    const cell = (v: string | Cell, i: number, extra: object = {}): Cell =>
      typeof v === 'object' && v !== null
        ? ({ alignment: align(i), ...extra, ...(v as object) } as Cell)
        : { text: String(v ?? ''), alignment: align(i), ...extra };
    return {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths:
          opts.widths ?? opts.head.map((_, i) => (i === 0 ? '*' : 'auto')),
        body: [
          opts.head.map((h, i) =>
            cell(h, i, {
              bold: true,
              color: '#ffffff',
              fillColor: PDF_COLOR.wood,
            }),
          ),
          ...opts.rows.map((r, ri) =>
            r.map((v, i) =>
              cell(v, i, ri % 2 ? { fillColor: PDF_COLOR.zebra } : {}),
            ),
          ),
          ...(opts.total
            ? [
                opts.total.map((v, i) =>
                  cell(v, i, { bold: true, fillColor: PDF_COLOR.cream }),
                ),
              ]
            : []),
        ],
      },
      layout: {
        hLineWidth: (i, node) =>
          i === 0 || i === node.table.body.length ? 0.8 : 0.4,
        vLineWidth: () => 0,
        hLineColor: () => PDF_COLOR.line,
        paddingLeft: () => 6,
        paddingRight: () => 6,
        paddingTop: () => 4,
        paddingBottom: () => 4,
      },
      fontSize: opts.fontSize ?? 9,
    };
  }

  /** Kotak catatan berlatar krem (mis. terbilang, catatan audit). */
  static note(content: Content, fillColor: string = PDF_COLOR.cream): Content {
    return {
      table: { widths: ['*'], body: [[{ stack: [content], fillColor }]] },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: (i) => (i === 0 ? 2.5 : 0),
        vLineColor: () => PDF_COLOR.woodLight,
        paddingLeft: () => 10,
        paddingRight: () => 10,
        paddingTop: () => 7,
        paddingBottom: () => 7,
      },
    };
  }
}

@Global()
@Module({ providers: [PdfService], exports: [PdfService] })
export class PdfModule {}
