// Load test k6 (S8-07.2, NFR-08): 50 pengguna bersamaan, target p95 < 500 ms, error < 1%.
//   k6 run -e API=https://api.staging.antasena.id/api/v1 -e PASSWORD=... scripts/load/k6-api.js
// Jalankan di staging dengan data hasil migrasi, bukan di produksi.
import http from 'k6/http';
import { check, sleep } from 'k6';

const API = (__ENV.API || 'http://localhost:4000/api/v1').replace(/\/$/, '');
const PASSWORD = __ENV.PASSWORD || 'demo1234';
const ACCOUNTS = (__ENV.ACCOUNTS || 'budi@antasena.id,lia@antasena.id,rina@antasena.id,admin@antasena.id').split(',');

export const options = {
  scenarios: {
    staff: { executor: 'ramping-vus', startVUs: 0, stages: [{ duration: '30s', target: 50 }, { duration: '2m', target: 50 }, { duration: '15s', target: 0 }] },
  },
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

/** Login sekali per akun; cookie sesi dibagikan ke semua VU. */
export function setup() {
  return ACCOUNTS.map((email) => {
    const res = http.post(`${API}/auth/login`, JSON.stringify({ email, password: PASSWORD }), { headers: { 'Content-Type': 'application/json' } });
    check(res, { 'login 200': (r) => r.status === 200 });
    const cookie = Object.entries(res.cookies).map(([k, v]) => `${k}=${v[0].value}`).join('; ');
    const props = http.get(`${API}/properties`, { headers: { Cookie: cookie } }).json('data');
    return { cookie, propertyId: props && props[0] ? props[0].id : '' };
  });
}

const PATHS = [
  ['/dashboard/badges', 6], ['/dashboard', 3], ['/dashboard/agenda', 2], ['ROOMS', 3], ['/tenants?pageSize=20', 2],
  ['/invoices?pageSize=20', 3], ['/tickets?status=ACTIVE&pageSize=50', 2], ['/tickets/summary', 2], ['/inspections/today', 1],
  ['/notifications/unread-count', 4], ['/reports/aging', 1], ['/search?q=10', 1],
].flatMap(([p, w]) => Array(w).fill(p));

export default function (sessions) {
  const s = sessions[__VU % sessions.length];
  let path = PATHS[Math.floor(Math.random() * PATHS.length)];
  if (path === 'ROOMS') path = `/properties/${s.propertyId}/rooms`;
  const res = http.get(API + path, { headers: { Cookie: s.cookie }, tags: { name: path.split('?')[0].replace(/[0-9a-f-]{36}/, ':id') } });
  check(res, { 'status 200': (r) => r.status === 200 });
  sleep(0.5 + Math.random());
}
