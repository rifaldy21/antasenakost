'use client';
import { useState } from 'react';
import Link from 'next/link';
import { invoices as seed, invoiceTotal, type Invoice, type InvoiceStatus } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { levelsFor, roleName, useAccessStore, type ApprovalLevel, type ApprovalPolicy, type Decision, type RoleRow } from '@/lib/access-store';
import type { Perm, RoleDef } from '@/lib/roles';
import { Badge, PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';

type TabId = 'Semua' | 'Saya' | InvoiceStatus;
const tabs: TabId[] = ['Semua', 'Saya', 'Unpaid', 'Pending', 'Overdue', 'Paid', 'Cancelled'];
const tabLabel = (t: TabId) => (t === 'Saya' ? 'Menunggu saya' : t);

/** Contoh: bukti Fajar sudah diverifikasi Budi (tingkat 1) dan menunggu Owner; bukti Gilang belum diverifikasi. */
const SEED_DECISIONS: Record<string, Decision[]> = { 'INV-BGR-2612-210': [{ step: 1, uid: 'budi', by: 'Budi (Staff)', at: '09-12-2026 08.55' }] };
const now = () => new Date().toLocaleString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\//g, '-').replace(',', '').replace(':', '.');

type Can = (perm: Perm, pid?: string) => boolean;

/** Alasan pengguna ini belum bisa memutus tingkat yang sedang berjalan, atau null bila bisa. */
function blockFor(def: RoleDef, can: Can, roles: RoleRow[], policy: ApprovalPolicy, inv: Invoice, decisions: Decision[]): string | null {
  const levels = levelsFor(policy, invoiceTotal(inv));
  const cur = levels[decisions.length];
  if (!cur) return 'Semua tingkat sudah disetujui.';
  const who = cur.roleIds.map(roleName).join(' / ');
  if (!cur.roleIds.includes(def.id)) return `Menunggu ${cur.name} oleh ${who}.`;
  const role = roles.find((r) => r.id === def.id);
  if (role?.scope === 'PROPERTY' && !can('payment.verify', inv.propertyId)) return `Menunggu ${cur.name} oleh ${who} yang ditugaskan di properti ini.`;
  if (policy.distinct && decisions.some((d) => d.uid === def.uid)) return `Anda sudah menyetujui tingkat sebelumnya; ${cur.name} harus oleh orang lain (${who}).`;
  return null;
}

function ApprovalSteps({ levels, decisions, rejected }: { levels: ApprovalLevel[]; decisions: Decision[]; rejected?: boolean }) {
  return (
    <ol className="approval-steps" aria-label="Tahap persetujuan">
      {levels.map((l, i) => {
        const d = decisions.find((x) => x.step === i + 1);
        const state = d ? 'done' : i === decisions.length ? (rejected ? 'rejected' : 'now') : '';
        return (
          <li key={i} className={state}>
            <span className="dot" aria-hidden="true">{d ? '✓' : state === 'rejected' ? '✕' : i + 1}</span>
            <span>
              <b>{l.name}</b> <span className="muted">· {l.roleIds.map(roleName).join(' / ')}</span>
              <span className="small muted" style={{ display: 'block' }}>{d ? `Disetujui ${d.by} · ${d.at}` : state === 'now' ? 'Sedang menunggu' : 'Belum'}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function Tagihan() {
  const { def, can } = useRole();
  const { policy, roles } = useAccessStore();
  const [list, setList] = useState<Invoice[]>(() => seed.filter((i) => def.scope.includes(i.propertyId)));
  const [decisions, setDecisions] = useState<Record<string, Decision[]>>(SEED_DECISIONS);
  const [tab, setTab] = useState<TabId>('Semua');
  const [sel, setSel] = useState('INV-BGR-2612-210');
  const [reason, setReason] = useState('');
  const [toast, setToast] = useState('');
  const decOf = (no: string) => decisions[no] ?? [];
  const blocked = (i: Invoice) => blockFor(def, can, roles, policy, i, decOf(i.no));
  const awaiting = list.filter((i) => i.status === 'Pending' && !blocked(i));
  const shown = tab === 'Saya' ? awaiting : list.filter((i) => tab === 'Semua' || i.status === tab);
  const inv = list.find((i) => i.no === sel) ?? list[0];
  const record = !!inv && can('payment.verify', inv.propertyId);
  const levels = inv ? levelsFor(policy, invoiceTotal(inv)) : [];
  const done = inv ? decOf(inv.no) : [];
  const block = inv?.status === 'Pending' ? blocked(inv) : null;
  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(''), 3500); };
  const update = (status: InvoiceStatus, method?: string) => setList((l) => l.map((i) => (i.no === inv.no ? { ...i, status, method: method ?? i.method } : i)));
  const me = (): Decision => ({ step: done.length + 1, uid: def.uid ?? def.id, by: `${def.user} (${def.label})`, at: now() });

  const approve = () => {
    const next = [...done, me()];
    setDecisions((d) => ({ ...d, [inv.no]: next }));
    if (next.length >= levels.length) { update('Paid'); notify('Tingkat terakhir disetujui. Invoice Paid; kuitansi PDF dibuat dengan lampiran bukti bayar.'); }
    else { const n = levels[next.length]; notify(`Disetujui di tingkat ${next.length}. Menunggu ${n.name} (${n.roleIds.map(roleName).join(' / ')}); notifikasi terkirim.`); }
  };
  const reject = () => {
    if (!reason) return notify('Isi alasan penolakan.');
    setDecisions((d) => ({ ...d, [inv.no]: [] }));
    update(inv.lateFee > 0 ? 'Overdue' : 'Unpaid');
    setReason('');
    notify(`Ditolak di tingkat ${done.length + 1}. Invoice kembali belum dibayar; penghuni diberi tahu.`);
  };
  const cash = () => {
    const first = levels[0];
    const step1 = !blockFor(def, can, roles, policy, { ...inv, status: 'Pending' }, []);
    const d = step1 ? [me()] : [];
    setDecisions((x) => ({ ...x, [inv.no]: d }));
    if (d.length >= levels.length) { update('Paid', 'Tunai'); notify('Pembayaran tunai dicatat. Invoice Paid, kuitansi dibuat.'); return; }
    update('Pending', 'Tunai');
    const n = levels[d.length];
    notify(`Tunai dicatat${step1 ? ` dan otomatis disetujui di tingkat 1 (${first.name})` : ''}. Menunggu ${n.name} (${n.roleIds.map(roleName).join(' / ')}).`);
  };

  return (
    <>
      <PageHead title="Tagihan & Pembayaran" sub={`Invoice terbit otomatis H-7 jatuh tempo · persetujuan pembayaran ${policy.levels.length} tingkat`}>
        <button className="btn" onClick={() => notify('Invoice periode Januari 2027 akan terbit otomatis pada 25-12-2026.')}>Jadwal invoice</button>
      </PageHead>
      <div className="tabs" role="tablist" aria-label="Status invoice">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={'tab' + (tab === t ? ' on' : '')} onClick={() => setTab(t)}>
            {tabLabel(t)} {t === 'Semua' ? list.length : t === 'Saya' ? awaiting.length : list.filter((i) => i.status === t).length}
          </button>
        ))}
      </div>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 table-wrap" style={{ padding: 8 }}>
          <table>
            <thead><tr><th>No. invoice</th><th>Tenant</th><th>Kamar</th><th>Jatuh tempo</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {shown.map((i) => {
                const lv = levelsFor(policy, invoiceTotal(i));
                const n = decOf(i.no).length;
                return (
                  <tr key={i.no} className={'click' + (i.no === sel ? ' sel' : '')} onClick={() => setSel(i.no)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(i.no)}>
                    <td className="small">{i.no}</td><td style={{ fontWeight: 600 }}>{i.tenant}</td><td>{i.room}</td><td>{i.due}</td><td style={{ fontWeight: 600 }}>{rupiah(invoiceTotal(i))}</td>
                    <td><Badge s={i.status} />{i.status === 'Pending' && lv[n] && <div className="small muted">{n + 1}/{lv.length} · {lv[n].name}</div>}</td>
                  </tr>
                );
              })}
              {shown.length === 0 && <tr><td colSpan={6} className="muted">{tab === 'Saya' ? 'Tidak ada pembayaran yang menunggu persetujuan Anda.' : 'Tidak ada invoice.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <aside className="card stack" aria-label="Detail invoice">
          <div className="row between"><h2>{inv.no}</h2><Badge s={inv.status} /></div>
          <div className="small muted">{inv.tenant} · Kamar {inv.room} · jatuh tempo {inv.due}{inv.method !== '—' ? ` · ${inv.method}` : ''}</div>
          <div className="sum">
            <span className="muted">Sewa</span><span>{rupiah(inv.rent)}</span>
            {inv.electricity > 0 && (<><span className="muted">Listrik</span><span>{rupiah(inv.electricity)}</span></>)}
            {inv.water > 0 && (<><span className="muted">Air</span><span>{rupiah(inv.water)}</span></>)}
            {inv.lateFee > 0 && (<><span className="muted">Denda keterlambatan</span><span style={{ color: 'var(--red)' }}>{rupiah(inv.lateFee)}</span></>)}
            {inv.discount > 0 && (<><span className="muted">Diskon</span><span>− {rupiah(inv.discount)}</span></>)}
            <span className="total">Total</span><span className="total">{rupiah(invoiceTotal(inv))}</span>
          </div>

          {inv.status === 'Pending' && (<>
            <div style={{ height: 110, borderRadius: 10, background: 'var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} className="small muted">[{inv.method === 'Tunai' ? 'Catatan pembayaran tunai' : 'Foto bukti transfer'}]</div>
            <h3 style={{ margin: 0 }}>Alur persetujuan</h3>
            <ApprovalSteps levels={levels} decisions={done} />
            {block ? (
              <div className="alert small" role="status">{block}</div>
            ) : (<>
              <div className="small" style={{ fontWeight: 600 }}>Keputusan Anda · tingkat {done.length + 1}: {levels[done.length]?.name}</div>
              <label className="field">Alasan bila ditolak<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: nominal tidak sesuai" /></label>
              <div className="row">
                <button className="btn danger" onClick={reject}>Tolak</button>
                <button className="btn primary" style={{ flex: 1 }} onClick={approve}>{done.length + 1 < levels.length ? `Setujui → lanjut tingkat ${done.length + 2}` : 'Setujui → Paid'}</button>
              </div>
            </>)}
          </>)}

          {!record && inv.status !== 'Pending' && (
            <div className="stack">
              <span className="readonly" style={{ alignSelf: 'flex-start' }}>Mode lihat · {def.label}</span>
              <p className="small muted" style={{ margin: 0 }}>Pembayaran yang menunggu tingkat persetujuan Anda muncul di tab &ldquo;Menunggu saya&rdquo;. Diskon, hapus denda, dan pembatalan ada di halaman Persetujuan.</p>
              {can('approve') && <Link href="/persetujuan" className="btn">Buka Persetujuan</Link>}
            </div>
          )}
          {record && (inv.status === 'Unpaid' || inv.status === 'Overdue') && (
            <div className="row">
              <button className="btn primary" style={{ flex: 1 }} onClick={cash}>Catat bayar tunai</button>
              <button className="btn" onClick={() => { setDecisions((x) => ({ ...x, [inv.no]: [] })); update('Pending', 'Transfer'); notify(`Bukti transfer diunggah. Menunggu ${levels[0].name}.`); }}>Unggah bukti</button>
              {can('payment.cancel', inv.propertyId) && <button className="btn danger" onClick={() => { update('Cancelled'); notify('Invoice dibatalkan. Tercatat di audit log.'); }}>Batalkan</button>}
              {can('payment.cancel.request', inv.propertyId) && <button className="btn danger" onClick={() => notify('Pengajuan pembatalan dikirim ke Owner.')}>Ajukan batal</button>}
            </div>
          )}
          {inv.status === 'Paid' && (<>
            {done.length > 0 && <><h3 style={{ margin: 0 }}>Riwayat persetujuan</h3><ApprovalSteps levels={levels.slice(0, done.length)} decisions={done} /></>}
            <div className="row">
              <button className="btn" onClick={() => window.print()}>Cetak kuitansi</button>
              {record && <button className="btn" onClick={() => notify('Credit note dibuat untuk koreksi. Invoice Paid tidak bisa diubah.')}>Buat credit note</button>}
            </div>
            <p className="small muted" style={{ margin: 0 }}>Kuitansi PDF melampirkan bukti bayar dan jejak persetujuan untuk audit.</p>
          </>)}
        </aside>
      </section>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
