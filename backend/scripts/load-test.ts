/**
 * Load test ringan tanpa dependensi (S8-07.2, NFR-08): N pengguna bersamaan memanggil endpoint
 * yang paling sering dibuka (dashboard, badge, daftar kamar/tenant/tagihan/keluhan, laporan),
 * lalu mencetak p50/p95/p99 per endpoint. Untuk staging/produksi pakai scripts/load/k6-api.js.
 *
 *   npm run load:test                         # 50 VU, 30 detik, http://localhost:4000/api/v1
 *   VUS=50 DURATION=60 API=https://api.staging.antasena.id/api/v1 npm run load:test
 *
 * Jalankan terhadap data seed/staging, bukan produksi (login memakai akun demo).
 * Keluar dengan kode 1 bila p95 gabungan ≥ 500 ms atau ada error.
 */
const API = (process.env.API ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');
const VUS = Number(process.env.VUS ?? 50);
const DURATION_S = Number(process.env.DURATION ?? 30);
const P95_TARGET_MS = Number(process.env.P95_MS ?? 500);
const PASSWORD = process.env.PASSWORD ?? 'demo1234';
const ACCOUNTS = (process.env.ACCOUNTS ?? 'budi@antasena.id,lia@antasena.id,rina@antasena.id,admin@antasena.id').split(',');

interface Session { email: string; cookie: string; propertyId?: string }

async function login(email: string): Promise<Session> {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`Login ${email} gagal: HTTP ${res.status}`);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  const props = (await (await fetch(`${API}/properties`, { headers: { Cookie: cookie } })).json()) as { data: { id: string }[] };
  return { email, cookie, propertyId: props.data[0]?.id };
}

/** Campuran request: bobot ≈ seberapa sering halaman dibuka staff/Owner. */
function scenario(s: Session): { name: string; path: string; weight: number }[] {
  const p = s.propertyId;
  return [
    { name: 'GET /dashboard/badges', path: '/dashboard/badges', weight: 6 },
    { name: 'GET /dashboard', path: '/dashboard', weight: 3 },
    { name: 'GET /dashboard/agenda', path: '/dashboard/agenda', weight: 2 },
    { name: 'GET /properties/:id/rooms', path: `/properties/${p}/rooms`, weight: 3 },
    { name: 'GET /tenants', path: '/tenants?pageSize=20', weight: 2 },
    { name: 'GET /invoices', path: '/invoices?pageSize=20', weight: 3 },
    { name: 'GET /tickets', path: '/tickets?status=ACTIVE&pageSize=50', weight: 2 },
    { name: 'GET /tickets/summary', path: '/tickets/summary', weight: 2 },
    { name: 'GET /inspections/today', path: '/inspections/today', weight: 1 },
    { name: 'GET /notifications/unread-count', path: '/notifications/unread-count', weight: 4 },
    { name: 'GET /reports/aging', path: '/reports/aging', weight: 1 },
    { name: 'GET /search', path: '/search?q=10', weight: 1 },
  ];
}

const pct = (sorted: number[], q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : 0);

async function main() {
  console.log(`Load test ${VUS} VU · ${DURATION_S} detik · ${API}`);
  const sessions = await Promise.all(ACCOUNTS.map(login));
  const timings = new Map<string, number[]>();
  const errors = new Map<string, number>();
  const end = Date.now() + DURATION_S * 1000;

  async function vu(i: number) {
    const s = sessions[i % sessions.length];
    const mix = scenario(s).flatMap((r) => Array<typeof r>(r.weight).fill(r));
    while (Date.now() < end) {
      const r = mix[Math.floor(Math.random() * mix.length)];
      const t0 = performance.now();
      try {
        const res = await fetch(API + r.path, { headers: { Cookie: s.cookie, Accept: 'application/json' } });
        await res.arrayBuffer();
        const ms = performance.now() - t0;
        if (!res.ok) errors.set(`${r.name} HTTP ${res.status}`, (errors.get(`${r.name} HTTP ${res.status}`) ?? 0) + 1);
        else timings.set(r.name, [...(timings.get(r.name) ?? []), ms]);
      } catch (e) {
        errors.set(`${r.name} ${(e as Error).message}`, (errors.get(`${r.name} ${(e as Error).message}`) ?? 0) + 1);
      }
      // Jeda "berpikir" 0,5–1,5 detik seperti pengguna sungguhan.
      await new Promise((r2) => setTimeout(r2, 500 + Math.random() * 1000));
    }
  }

  await Promise.all(Array.from({ length: VUS }, (_, i) => vu(i)));

  const all = [...timings.values()].flat().sort((a, b) => a - b);
  const rows = [...timings.entries()]
    .map(([name, t]) => {
      const s = [...t].sort((a, b) => a - b);
      return { endpoint: name, n: s.length, p50: Math.round(pct(s, 0.5)), p95: Math.round(pct(s, 0.95)), p99: Math.round(pct(s, 0.99)), max: Math.round(s[s.length - 1]) };
    })
    .sort((a, b) => b.p95 - a.p95);
  console.table(rows);
  const p95 = Math.round(pct(all, 0.95));
  const errCount = [...errors.values()].reduce((s, n) => s + n, 0);
  console.log(`Total ${all.length} request sukses (${(all.length / DURATION_S).toFixed(1)} req/s) · p50 ${Math.round(pct(all, 0.5))} ms · p95 ${p95} ms · p99 ${Math.round(pct(all, 0.99))} ms · error ${errCount}`);
  if (errCount) console.log('Error:', Object.fromEntries(errors));
  const pass = p95 < P95_TARGET_MS && errCount === 0;
  console.log(pass ? `LULUS: p95 < ${P95_TARGET_MS} ms tanpa error.` : `GAGAL: target p95 < ${P95_TARGET_MS} ms tanpa error.`);
  process.exit(pass ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
