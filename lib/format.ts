export const rupiah = (n: number) => 'Rp ' + n.toLocaleString('id-ID');
export const juta = (n: number) => 'Rp ' + (n / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
export const pct = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';
