'use client';
import { useState } from 'react';
import { CATEGORIES, SLA_HOURS, useTickets, type TicketCategory, type TicketPriority } from '@/lib/tickets';
import { PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';
import { TicketBadge, TicketTimeline } from '@/components/TicketParts';

const PRIORITIES: { id: TicketPriority; hint: string }[] = [
  { id: 'Rendah', hint: 'Tidak mengganggu aktivitas' },
  { id: 'Sedang', hint: 'Mengganggu, masih bisa ditunggu' },
  { id: 'Tinggi', hint: 'Sangat mengganggu' },
  { id: 'Darurat', hint: 'Air mati total, korsleting, bocor besar' },
];

export default function LaporKerusakan() {
  const { def } = useRole();
  const room = '101';
  const { list, add, update } = useTickets();
  const mine = list.filter((t) => t.tenant === def.user && t.propertyId === def.scope[0]);
  const [cat, setCat] = useState<TicketCategory>('Air');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('Sedang');
  const [visit, setVisit] = useState('Hari ini 16.00–18.00');
  const [allowEnter, setAllowEnter] = useState(true);
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const examples = CATEGORIES.find((c) => c.id === cat)?.examples ?? [];

  const submit = () => {
    if (!title.trim()) return setError('Tulis judul masalah, atau pilih salah satu contoh.');
    if (detail.trim().length < 10) return setError('Jelaskan sedikit lebih detail (minimal 10 karakter).');
    setError('');
    const id = add({ propertyId: def.scope[0], room, tenant: def.user, category: cat, priority, title: title.trim(), detail: detail.trim(), photos, visit, allowEnter });
    setSent(id); setOpen(id); setTitle(''); setDetail(''); setPhotos([]);
  };

  return (
    <>
      <PageHead title="Lapor kerusakan" sub={`Kamar ${room} · laporan langsung diteruskan ke staff Kost Living Bogor`} />
      {sent && <div className="alert ok" role="status">Laporan {sent} terkirim ke staff. Target respons maksimal {SLA_HOURS[priority]} jam. Pantau statusnya di daftar laporan.</div>}
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 stack">
          <h2>Apa masalahnya?</h2>
          <div className="grid g4">
            {CATEGORIES.map((c) => (
              <button key={c.id} type="button" className={'role-card' + (cat === c.id ? ' on' : '')} aria-pressed={cat === c.id} onClick={() => { setCat(c.id); setTitle(''); }} style={{ flexDirection: 'column', gap: 2 }}>
                <b>{c.id}</b><span className="small muted">{c.hint}</span>
              </button>
            ))}
          </div>
          {examples.length > 0 && (
            <div className="row" style={{ gap: 6 }}>
              {examples.map((x) => (
                <button key={x} type="button" className="chip" aria-pressed={title === x} onClick={() => setTitle(x)}
                  style={{ cursor: 'pointer', border: '1px solid var(--line-2)', background: title === x ? 'var(--wood)' : '#fff', color: title === x ? '#fff' : 'var(--ink)' }}>{x}</button>
              ))}
            </div>
          )}
          <label className="field">Judul *<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="mis. AC tidak dingin" /></label>
          <label className="field">Detail *<textarea rows={3} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Sejak kapan, seberapa parah, sudah dicoba apa saja" /></label>
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 600, color: 'var(--ink-2)', marginBottom: 6 }}>Tingkat urgensi</legend>
            <div className="grid g4">
              {PRIORITIES.map((p) => (
                <button key={p.id} type="button" className={'role-card' + (priority === p.id ? ' on' : '')} aria-pressed={priority === p.id} onClick={() => setPriority(p.id)} style={{ flexDirection: 'column', gap: 2 }}>
                  <b style={{ color: p.id === 'Darurat' ? 'var(--red)' : undefined }}>{p.id}</b><span className="small muted">{p.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid g2">
            <label className="field">Waktu kunjungan yang nyaman<select value={visit} onChange={(e) => setVisit(e.target.value)}>{['Secepatnya', 'Hari ini 16.00–18.00', 'Hari ini 19.00–21.00', 'Besok pagi', 'Sabtu pagi', 'Kapan saja'].map((v) => <option key={v}>{v}</option>)}</select></label>
            <label className="field">Foto / video (opsional)<input type="file" accept="image/*,video/*" multiple onChange={(e) => setPhotos(Array.from(e.target.files ?? [], (f: { name: string }) => f.name))} /></label>
          </div>
          <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={allowEnter} onChange={(e) => setAllowEnter(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--wood)' }} />Teknisi boleh masuk kamar saat saya tidak di tempat</label>
          {error && <div className="alert red small" role="alert">{error}</div>}
          <div><button className="btn primary" onClick={submit}>Kirim laporan</button></div>
        </div>

        <aside className="card stack" aria-label="Laporan saya">
          <h2>Laporan saya</h2>
          {mine.length === 0 && <p className="small muted" style={{ margin: 0 }}>Belum ada laporan.</p>}
          {mine.map((t) => (
            <div key={t.id} className="stack" style={{ gap: 6, borderBottom: '1px solid var(--row)', paddingBottom: 10 }}>
              <button type="button" onClick={() => setOpen(open === t.id ? null : t.id)} className="row between" aria-expanded={open === t.id} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                <span><b className="small">{t.title}</b><span className="small muted" style={{ display: 'block' }}>{t.id} · {t.createdAt}</span></span>
                <TicketBadge s={t.status} />
              </button>
              {open === t.id && (
                <>
                  <TicketTimeline t={t} />
                  {t.status === 'Selesai' && !t.rating && (
                    <div className="row small" style={{ gap: 6 }}>
                      Sudah beres? Beri nilai:
                      {[1, 2, 3, 4, 5].map((n) => <button key={n} className="btn sm" aria-label={`${n} bintang`} onClick={() => update(t.id, { rating: n, status: 'Ditutup' }, def.user, `Dikonfirmasi selesai, nilai ${n}/5.`)}>{n}★</button>)}
                    </div>
                  )}
                  {t.status === 'Selesai' && !t.rating && <button className="btn sm" onClick={() => update(t.id, { status: 'Diproses' }, def.user, 'Masalah muncul lagi, laporan dibuka kembali.')}>Masih bermasalah</button>}
                  {t.rating && <span className="small muted">Nilai Anda: {'★'.repeat(t.rating)}</span>}
                </>
              )}
            </div>
          ))}
        </aside>
      </section>
    </>
  );
}
