import type { Alignment, Content } from 'pdfmake/interfaces';
import { formatDmy } from '../common/time/jakarta';
import { rp } from '../contracts/contract-pdf';
import { PdfService, type PdfDocument } from '../pdf/pdf.service';
import {
  monthLabel,
  REVENUE_COMPONENTS,
  REVENUE_LABEL,
  toCsv,
} from './report-rules';
import type { ReportsService } from './reports.service';

type Cell = string | number | null;
type Revenue = Awaited<ReturnType<ReportsService['revenue']>>;
type Occupancy = Awaited<ReturnType<ReportsService['occupancy']>>;
type Aging = Awaited<ReturnType<ReportsService['aging']>>;

/** Satu definisi tabel untuk CSV dan PDF, agar isi ekspor selalu sama. */
export interface ReportTable {
  title: string;
  fileBase: string;
  meta: string[];
  head: string[];
  /** Kolom angka rupiah (rata kanan, diformat di PDF; angka polos di CSV). */
  money: number[];
  rows: Cell[][];
  footer?: Cell[];
  extra?: { title: string; head: string[]; money: number[]; rows: Cell[][] };
}

const propertyLine = (props: { name: string }[]) =>
  `Properti: ${props.map((p) => p.name).join(', ') || '—'}`;
const periodLine = (from: string, to: string) =>
  `Periode: ${from === to ? monthLabel(from) : `${monthLabel(from)} – ${monthLabel(to)}`}`;

export function revenueTable(r: Revenue): ReportTable {
  const head = [
    'Bulan',
    ...REVENUE_COMPONENTS.map((c) => REVENUE_LABEL[c]),
    'Total',
  ];
  return {
    title: 'Laporan Pendapatan',
    fileBase: `laporan-pendapatan-${r.from}_${r.to}`,
    meta: [
      periodLine(r.from, r.to),
      propertyLine(r.properties),
      'Diakui saat invoice lunas; deposit tidak termasuk pendapatan.',
    ],
    head,
    money: head.map((_, i) => i).slice(1),
    rows: r.months.map((m) => [
      m.label,
      ...REVENUE_COMPONENTS.map((c) => m[c]),
      m.total,
    ]),
    footer: [
      'Total',
      ...REVENUE_COMPONENTS.map((c) => r.total[c]),
      r.total.total,
    ],
    extra:
      r.byProperty.length > 1
        ? {
            title: 'Per properti',
            head: [
              'Properti',
              ...REVENUE_COMPONENTS.map((c) => REVENUE_LABEL[c]),
              'Total',
            ],
            money: head.map((_, i) => i).slice(1),
            rows: r.byProperty.map((p) => [
              p.property.name,
              ...REVENUE_COMPONENTS.map((c) => p[c]),
              p.total,
            ]),
          }
        : undefined,
  };
}

export function occupancyTable(o: Occupancy): ReportTable {
  return {
    title: 'Laporan Okupansi',
    fileBase: `laporan-okupansi-${o.from}_${o.to}`,
    meta: [
      periodLine(o.from, o.to),
      propertyLine(o.properties),
      'Posisi akhir bulan dari snapshot harian; bulan berjalan memakai kondisi saat ini.',
    ],
    head: [
      'Bulan',
      'Kamar',
      'Occupied',
      'Reserved',
      'Available',
      'Maintenance',
      'Cleaning',
      'Okupansi (%)',
    ],
    money: [],
    rows: o.months.map((m) =>
      m.source
        ? [
            m.label,
            m.total,
            m.occupied,
            m.reserved,
            m.available,
            m.maintenance,
            m.cleaning,
            m.pct,
          ]
        : [m.label, null, null, null, null, null, null, 'Tidak ada data'],
    ),
    extra: {
      title: `Per properti (${formatDmy(o.date)})`,
      head: [
        'Properti',
        'Kamar',
        'Occupied',
        'Reserved',
        'Available',
        'Maintenance',
        'Cleaning',
        'Okupansi (%)',
      ],
      money: [],
      rows: o.byProperty.map((p) => [
        p.property.name,
        p.total,
        p.occupied,
        p.reserved,
        p.available,
        p.maintenance,
        p.cleaning,
        p.pct,
      ]),
    },
  };
}

export function agingTable(a: Aging): ReportTable {
  return {
    title: 'Laporan Tunggakan',
    fileBase: `laporan-tunggakan-${a.date}`,
    meta: [`Per tanggal: ${formatDmy(a.date)}`, propertyLine(a.properties)],
    head: [
      'Invoice',
      'Tenant',
      'Kamar',
      'Properti',
      'Jatuh tempo',
      'Hari terlambat',
      'Umur',
      'Status',
      'Total',
    ],
    money: [8],
    rows: a.items.map((i) => [
      i.number,
      i.tenant.fullName,
      i.room.number,
      i.property.code,
      formatDmy(i.dueDate),
      i.daysLate,
      a.buckets.find((b) => b.bucket === i.bucket)!.label,
      i.statusLabel,
      i.total,
    ]),
    footer: [
      'Total',
      null,
      null,
      null,
      null,
      null,
      null,
      `${a.total.count} invoice`,
      a.total.amount,
    ],
    extra: {
      title: 'Ringkasan umur tunggakan',
      head: ['Umur', 'Jumlah invoice', 'Nilai'],
      money: [2],
      rows: a.buckets.map((b) => [b.label, b.count, b.amount]),
    },
  };
}

export function tableCsv(t: ReportTable): string {
  const rows: Cell[][] = [
    [t.title],
    ...t.meta.map((m) => [m]),
    [],
    t.head,
    ...t.rows,
  ];
  if (t.footer) rows.push(t.footer);
  if (t.extra) rows.push([], [t.extra.title], t.extra.head, ...t.extra.rows);
  return toCsv(rows);
}

function pdfTable(
  head: string[],
  money: number[],
  rows: Cell[][],
  footer?: Cell[],
  fontSize = 8.5,
): Content {
  const fmt = (v: Cell, i: number) =>
    v === null
      ? ''
      : money.includes(i) && typeof v === 'number'
        ? rp(v)
        : typeof v === 'number'
          ? v.toLocaleString('id-ID')
          : v;
  const align = (i: number): Alignment =>
    i > 0 && (money.includes(i) || rows.some((r) => typeof r[i] === 'number'))
      ? 'right'
      : 'left';
  return {
    margin: [0, 4, 0, 14],
    stack: [
      PdfService.dataTable({
        head,
        align: head.map((_, i) => align(i)),
        rows: rows.map((r) => r.map((v, i) => fmt(v, i))),
        total: footer?.map((v, i) => fmt(v, i)),
        fontSize,
      }),
    ],
  };
}

/** Tabel lebar (banyak kolom) dicetak mendatar agar angka tidak terpotong. */
const WIDE_COLUMNS = 6;

export function tablePdf(t: ReportTable, printedAt: string): PdfDocument {
  const wide =
    Math.max(t.head.length, t.extra?.head.length ?? 0) > WIDE_COLUMNS;
  const size = wide ? 8 : 8.5;
  return {
    title: t.title,
    orientation: wide ? 'landscape' : 'portrait',
    meta: [['Dicetak', printedAt]],
    content: [
      PdfService.note({
        stack: t.meta.map((m, i): Content => ({
          text: m,
          fontSize: 8.5,
          bold: i === 0,
          margin: [0, 0, 0, 1],
        })),
      }),
      { text: ' ', fontSize: 6 },
      t.rows.length
        ? pdfTable(t.head, t.money, t.rows, t.footer, size)
        : { text: 'Tidak ada data.', italics: true, margin: [0, 4, 0, 12] },
      ...(t.extra
        ? [
            { text: t.extra.title, style: 'h2' } as Content,
            pdfTable(
              t.extra.head,
              t.extra.money,
              t.extra.rows,
              undefined,
              size,
            ),
          ]
        : []),
    ],
  };
}
