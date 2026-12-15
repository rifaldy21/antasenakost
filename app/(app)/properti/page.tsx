import { properties, rooms } from '@/lib/data';
import { PageHead } from '@/components/ui';
import { getRoleDef } from '@/lib/session';
import { canDo } from '@/lib/roles';

export const metadata = { title: 'Properti' };

export default function Properti() {
  const def = getRoleDef();
  const manage = canDo(def, 'property.manage');
  const list = properties.filter((p) => def.scope.includes(p.id));
  return (
    <>
      <PageHead title="Properti" sub="Lokasi kost yang dikelola Antasena Tropical">
        {manage ? <a className="btn primary" href="/properti/baru">+ Tambah properti</a> : <span className="readonly">Mode lihat · {def.label}</span>}
      </PageHead>
      <section className="grid g2">
        {list.map((p) => {
          const rs = rooms.filter((r) => r.propertyId === p.id);
          const occ = rs.filter((r) => r.status === 'Occupied').length;
          return (
            <article key={p.id} className="card stack">
              <div className="row between"><h2 style={{ fontSize: 18 }}>{p.name}</h2><span className="chip" style={{ background: 'var(--sand)', color: 'var(--wood-dark)' }}>{occ}/{rs.length} terisi</span></div>
              <dl className="dl">
                <dt>Alamat</dt><dd>{p.address}, {p.city}</dd>
                <dt>PIC</dt><dd>{p.pic}</dd>
                <dt>Lantai / kamar</dt><dd>{p.floors} lantai · {p.rooms} kamar</dd>
                <dt>Fasilitas</dt><dd>{p.facilities.join(' · ')}</dd>
                <dt>Check-in / out</dt><dd>{p.checkIn} / {p.checkOut}</dd>
              </dl>
              <div className="row">
                <a className="btn" href={`/kamar?p=${p.id}`}>Lihat kamar</a>
                {canDo(def, 'room.create', p.id) && <a className="btn" href={`/kamar/atur?p=${p.id}`}>Pengaturan kamar</a>}
                {manage && <a className="btn" href={`/properti/${p.id}/ubah`}>Edit properti & tipe kamar</a>}
              </div>
            </article>
          );
        })}
      </section>
      <section className="card stack">
        <div className="row between"><h2>Pengaturan default per properti</h2>{manage && <button className="btn sm">Ubah pengaturan</button>}</div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Pengaturan</th>{list.map((p) => <th key={p.id}>{p.name.replace('Kost Living ', '')}</th>)}</tr></thead>
            <tbody>
              {[['Masa hold booking', '24 jam'], ['Invoice terbit sebelum jatuh tempo', '7 hari'], ['Denda keterlambatan', 'Rp 50.000 / hari'], ['Batas diskon tanpa approval Owner', 'Rp 100.000']].map(([k, v]) => (
                <tr key={k}><td>{k}</td>{list.map((p) => <td key={p.id}>{v}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
