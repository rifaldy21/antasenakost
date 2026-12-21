'use client';
import type * as ExcelNS from 'exceljs';

/**
 * Ekspor laporan ke .xlsx berkop (sama dengan backend `report-xlsx.ts`): judul, keterangan,
 * header berwarna, angka Rupiah yang tetap bisa dihitung, baris total, filter, dan judul beku.
 * exceljs dimuat saat tombol ekspor diklik agar tidak memperberat halaman.
 */
export type Cell = string | number | null;
export interface ReportTable {
  title: string;
  fileBase: string;
  meta: string[];
  head: string[];
  /** Indeks kolom rupiah. Kolom yang judulnya berisi "%" diformat persen. */
  money: number[];
  rows: Cell[][];
  footer?: Cell[];
}

const C = { wood: 'FF5E3820', woodLight: 'FF8A5A36', cream: 'FFF6EFE6', zebra: 'FFFBF8F4', line: 'FFE2D6C8', muted: 'FF6F655D', white: 'FFFFFFFF' };
const FONT = 'Calibri';
const MONEY_FMT = '"Rp" #,##0;[Red]-"Rp" #,##0;"Rp" 0';
const INT_FMT = '#,##0';
const PCT_FMT = '0.0" %"';
const thin = { style: 'thin' as const, color: { argb: C.line } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const fill = (argb: string): ExcelNS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const numFmt = (t: ReportTable, i: number) => (t.money.includes(i) ? MONEY_FMT : /%/.test(t.head[i]) ? PCT_FMT : INT_FMT);
const displayLength = (v: Cell, fmt: string) => {
  if (v === null) return 0;
  if (typeof v === 'string') return v.length;
  const n = Math.round(v).toLocaleString('id-ID').length;
  return fmt === MONEY_FMT ? n + 3 : fmt === PCT_FMT ? n + 4 : n;
};

export async function tableXlsx(t: ReportTable, printedAt: string): Promise<Blob> {
  const mod = await import('exceljs');
  const ExcelJS = ('default' in mod ? mod.default : mod) as typeof mod;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Antasena Smart Kost';
  wb.created = new Date();
  wb.title = t.title;
  const cols = t.head.length;
  const ws = wb.addWorksheet(t.title.slice(0, 31), {
    views: [{ showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: cols > 6 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
    headerFooter: { oddFooter: `&L&8Antasena Smart Kost · ${t.title}&R&8Halaman &P dari &N` },
  });

  const line = (r: number, text: string, font: Partial<ExcelNS.Font>, height?: number) => {
    ws.mergeCells(r, 1, r, cols);
    const c = ws.getCell(r, 1);
    c.value = text;
    c.font = { name: FONT, ...font };
    c.alignment = { vertical: 'middle', wrapText: true };
    if (height) ws.getRow(r).height = height;
  };
  line(1, 'ANTASENA SMART KOST', { size: 9, bold: true, color: { argb: C.woodLight } });
  line(2, t.title.toUpperCase(), { size: 16, bold: true, color: { argb: C.wood } }, 26);
  let r = 3;
  for (const m of t.meta) line(r++, m, { size: 10, color: { argb: C.muted } });
  line(r++, `Dicetak: ${printedAt}`, { size: 10, italic: true, color: { argb: C.muted } });
  for (let i = 1; i <= cols; i++) ws.getCell(r, i).border = { top: { style: 'medium', color: { argb: C.wood } } };
  r += 1;

  const header = r;
  t.head.forEach((h, i) => {
    const c = ws.getRow(header).getCell(i + 1);
    c.value = h;
    c.font = { name: FONT, bold: true, color: { argb: C.white }, size: 11 };
    c.fill = fill(C.wood);
    c.border = BORDER;
    c.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center', wrapText: true };
  });
  ws.getRow(header).height = 22;
  t.rows.forEach((row, ri) => {
    const xr = ws.getRow(++r);
    row.forEach((v, i) => {
      const c = xr.getCell(i + 1);
      c.value = v;
      c.font = { name: FONT, size: 11 };
      c.border = BORDER;
      if (ri % 2 === 1) c.fill = fill(C.zebra);
      if (typeof v === 'number') { c.numFmt = numFmt(t, i); c.alignment = { horizontal: 'right', vertical: 'middle' }; }
      else c.alignment = { horizontal: 'left', vertical: 'middle' };
    });
  });
  const lastData = r;
  if (t.footer) {
    const xr = ws.getRow(++r);
    t.footer.forEach((v, i) => {
      const c = xr.getCell(i + 1);
      c.value = v;
      c.font = { name: FONT, bold: true, size: 11 };
      c.fill = fill(C.cream);
      c.border = { ...BORDER, top: { style: 'medium', color: { argb: C.wood } } };
      if (typeof v === 'number') { c.numFmt = numFmt(t, i); c.alignment = { horizontal: 'right' }; }
    });
  }
  if (t.rows.length) {
    ws.views = [{ state: 'frozen', ySplit: header, showGridLines: false }];
    ws.autoFilter = { from: { row: header, column: 1 }, to: { row: lastData, column: cols } };
    ws.pageSetup.printTitlesRow = `${header}:${header}`;
  }
  for (let i = 0; i < cols; i++) {
    const fmt = numFmt(t, i);
    const w = Math.max(Math.ceil(t.head[i].length / (t.head[i].length > 14 ? 2 : 1)), ...t.rows.map((x) => displayLength(x[i] ?? null, fmt)), t.footer ? displayLength(t.footer[i] ?? null, fmt) : 0);
    ws.getColumn(i + 1).width = Math.min(Math.max(w + 3, 10), 48);
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
