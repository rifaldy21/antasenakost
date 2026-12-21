import * as ExcelJS from 'exceljs';
import type { ReportTable } from './report-export';

type Cell = string | number | null;

/** Warna sama dengan PDF (PDF_COLOR) agar ekspor Excel & PDF serasi. */
const C = {
  wood: 'FF5E3820',
  woodLight: 'FF8A5A36',
  cream: 'FFF6EFE6',
  zebra: 'FFFBF8F4',
  line: 'FFE2D6C8',
  muted: 'FF6F655D',
  white: 'FFFFFFFF',
};
const FONT = 'Calibri';
const MONEY_FMT = '"Rp" #,##0;[Red]-"Rp" #,##0;"Rp" 0';
const INT_FMT = '#,##0';
const PCT_FMT = '0.0" %"';

const thin = { style: 'thin' as const, color: { argb: C.line } };
const BORDER: Partial<ExcelJS.Borders> = {
  top: thin,
  left: thin,
  bottom: thin,
  right: thin,
};
const fill = (argb: string): ExcelJS.Fill => ({
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb },
});

interface Block {
  head: string[];
  money: number[];
  rows: Cell[][];
  footer?: Cell[];
}

/** Format angka per kolom: rupiah, persen (judul berisi "%"), atau bilangan bulat. */
const numFmt = (b: Block, i: number) =>
  b.money.includes(i) ? MONEY_FMT : /%/.test(b.head[i]) ? PCT_FMT : INT_FMT;

/** Panjang teks tampilan untuk menghitung lebar kolom. */
function displayLength(v: Cell, fmt: string): number {
  if (v === null) return 0;
  if (typeof v === 'string') return v.length;
  const n = Math.round(v).toLocaleString('id-ID').length;
  return fmt === MONEY_FMT ? n + 3 : fmt === PCT_FMT ? n + 4 : n;
}

/**
 * Tulis satu tabel mulai dari baris `start`. Mengembalikan nomor baris header dan baris terakhir.
 */
function writeBlock(ws: ExcelJS.Worksheet, b: Block, start: number) {
  const header = ws.getRow(start);
  b.head.forEach((h, i) => {
    const c = header.getCell(i + 1);
    c.value = h;
    c.font = { name: FONT, bold: true, color: { argb: C.white }, size: 11 };
    c.fill = fill(C.wood);
    c.border = BORDER;
    c.alignment = {
      vertical: 'middle',
      horizontal: i === 0 ? 'left' : 'center',
      wrapText: true,
    };
  });
  header.height = 22;

  let r = start;
  b.rows.forEach((row, ri) => {
    r++;
    const xr = ws.getRow(r);
    row.forEach((v, i) => {
      const c = xr.getCell(i + 1);
      c.value = v;
      c.font = { name: FONT, size: 11 };
      c.border = BORDER;
      if (ri % 2 === 1) c.fill = fill(C.zebra);
      if (typeof v === 'number') {
        c.numFmt = numFmt(b, i);
        c.alignment = { horizontal: 'right', vertical: 'middle' };
      } else {
        c.alignment = { horizontal: 'left', vertical: 'middle' };
        if (v !== null && i > 0 && b.rows.some((x) => typeof x[i] === 'number'))
          c.font = {
            name: FONT,
            size: 11,
            italic: true,
            color: { argb: C.muted },
          };
      }
    });
  });

  if (b.footer) {
    r++;
    const xr = ws.getRow(r);
    b.footer.forEach((v, i) => {
      const c = xr.getCell(i + 1);
      c.value = v;
      c.font = { name: FONT, bold: true, size: 11 };
      c.fill = fill(C.cream);
      c.border = {
        ...BORDER,
        top: { style: 'medium', color: { argb: C.wood } },
      };
      if (typeof v === 'number') {
        c.numFmt = numFmt(b, i);
        c.alignment = { horizontal: 'right' };
      }
    });
  }
  return { header: start, last: r };
}

/** Lebar kolom dari isi terpanjang semua tabel di sheet. */
function fitColumns(ws: ExcelJS.Worksheet, blocks: Block[], cols: number) {
  for (let i = 0; i < cols; i++) {
    let w = 0;
    for (const b of blocks) {
      if (i >= b.head.length) continue;
      const fmt = numFmt(b, i);
      w = Math.max(
        w,
        // Judul kolom boleh dibungkus dua baris.
        Math.ceil(b.head[i].length / (b.head[i].length > 14 ? 2 : 1)),
        ...b.rows.map((r) => displayLength(r[i] ?? null, fmt)),
        ...(b.footer ? [displayLength(b.footer[i] ?? null, fmt)] : []),
      );
    }
    ws.getColumn(i + 1).width = Math.min(Math.max(w + 3, 10), 48);
  }
}

/** Ekspor laporan ke .xlsx berkop: judul, keterangan, tabel berformat, total, dan filter. */
export async function tableXlsx(
  t: ReportTable,
  printedAt: string,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Antasena Smart Kost';
  wb.created = new Date();
  wb.title = t.title;

  const main: Block = {
    head: t.head,
    money: t.money,
    rows: t.rows,
    footer: t.footer,
  };
  const blocks = t.extra ? [main, t.extra] : [main];
  const cols = Math.max(...blocks.map((b) => b.head.length));
  const ws = wb.addWorksheet(t.title.slice(0, 31), {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: cols > 6 ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.5,
        bottom: 0.5,
        header: 0.2,
        footer: 0.2,
      },
    },
    headerFooter: {
      oddFooter: `&L&8Antasena Smart Kost · ${t.title}&R&8Halaman &P dari &N`,
    },
  });

  // Kop: merek, judul, keterangan laporan, waktu cetak.
  const line = (
    r: number,
    text: string,
    font: Partial<ExcelJS.Font>,
    height?: number,
  ) => {
    ws.mergeCells(r, 1, r, cols);
    const c = ws.getCell(r, 1);
    c.value = text;
    c.font = { name: FONT, ...font };
    c.alignment = { vertical: 'middle', wrapText: true };
    if (height) ws.getRow(r).height = height;
  };
  line(1, 'ANTASENA SMART KOST', {
    size: 9,
    bold: true,
    color: { argb: C.woodLight },
  });
  line(
    2,
    t.title.toUpperCase(),
    { size: 16, bold: true, color: { argb: C.wood } },
    26,
  );
  let r = 3;
  for (const m of t.meta) line(r++, m, { size: 10, color: { argb: C.muted } });
  line(r++, `Dicetak: ${printedAt}`, {
    size: 10,
    italic: true,
    color: { argb: C.muted },
  });
  // Garis bawah kop.
  for (let i = 1; i <= cols; i++)
    ws.getCell(r, i).border = {
      top: { style: 'medium', color: { argb: C.wood } },
    };
  r += 1;

  if (!t.rows.length) {
    line(r, 'Tidak ada data.', { italic: true, color: { argb: C.muted } });
    fitColumns(ws, blocks, cols);
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  const { header, last } = writeBlock(ws, main, r);
  ws.views = [{ state: 'frozen', ySplit: header, showGridLines: false }];
  ws.autoFilter = {
    from: { row: header, column: 1 },
    to: { row: main.footer ? last - 1 : last, column: main.head.length },
  };
  ws.pageSetup.printTitlesRow = `${header}:${header}`;

  if (t.extra) {
    r = last + 3;
    const c = ws.getCell(r - 1, 1);
    c.value = t.extra.title;
    c.font = { name: FONT, size: 12, bold: true, color: { argb: C.wood } };
    writeBlock(ws, t.extra, r);
  }
  fitColumns(ws, blocks, cols);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
