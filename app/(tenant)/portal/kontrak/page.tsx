import { properties, tenants } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';

export const metadata = { title: 'Kontrak saya' };

const rules = [
  'Jam tenang pukul 22.00–06.00.',
  'Tamu menginap wajib lapor pengelola, maksimal 2 malam per bulan.',
  'Dilarang merokok di dalam kamar dan membawa hewan peliharaan.',
  'Kerusakan fasilitas akibat kelalaian penghuni ditanggung penghuni.',
  'Pemberitahuan tidak memperpanjang kontrak paling lambat 30 hari sebelum berakhir.',
];

export default function Kontrak() {
  const me = tenants.find((t) => t.id === 'T001')!;
  const prop = properties.find((p) => p.id === me.propertyId)!;
  return (
    <>
      <PageHead title="Kontrak saya" sub={`${prop.name} · ${prop.address}, ${prop.city}`}>
        <button className="btn">Unduh kontrak (PDF)</button>
      </PageHead>
      <section className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <h2>Detail kontrak</h2>
          <dl className="dl">
            <dt>Penghuni</dt><dd>{me.name}</dd>
            <dt>Kamar</dt><dd>{me.room} · Standard · 12 m²</dd>
            <dt>Mulai</dt><dd>01-10-2026</dd>
            <dt>Berakhir</dt><dd>{me.contractEnd}</dd>
            <dt>Sewa bulanan</dt><dd>{rupiah(1_500_000)}</dd>
            <dt>Deposit</dt><dd>{rupiah(1_000_000)} (dikembalikan saat check-out)</dd>
            <dt>Kontak darurat</dt><dd>{me.emergency}</dd>
            <dt>Check-in / out</dt><dd>{prop.checkIn} / {prop.checkOut}</dd>
          </dl>
          <button className="btn primary">Ajukan perpanjangan</button>
        </div>
        <div className="card stack">
          <h2>Tata tertib</h2>
          <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>{rules.map((r) => <li key={r}>{r}</li>)}</ol>
          <h2 style={{ marginTop: 8 }}>Fasilitas</h2>
          <p className="small" style={{ margin: 0 }}>{prop.facilities.join(' · ')}</p>
        </div>
      </section>
    </>
  );
}
