export const rupiah = (n: number) => 'Rp ' + n.toLocaleString('id-ID');
export const juta = (n: number) => 'Rp ' + (n / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
export const pct = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';

/** Tanggal & jam WIB dari ISO string API: "11-12-2026 14.05". */
export const dateTimeWib = (iso: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return `${p.day}-${p.month}-${p.year} ${p.hour}.${p.minute}`;
};
