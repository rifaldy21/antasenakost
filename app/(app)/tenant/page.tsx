'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import { useProperties } from '@/lib/api/property';
import {
  CONTRACT_BADGE,
  CONTRACT_STATUS_LABEL,
  dmy,
  TENANT_STATUS_UI,
  TENANT_STATUSES,
  useTenant,
  useTenantHistory,
  useTenants,
  type ApiTenantStatus,
  type HistoryEventType,
  type TenantDetail,
} from '@/lib/api/tenant';
import { dateTimeWib, rupiah } from '@/lib/format';
import { Badge, PageHead } from '@/components/ui';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import PropertyFilter from '@/components/PropertyFilter';
import FileUpload from '@/components/FileUpload';
import TenantForm from '@/components/tenant/TenantForm';
import { useRole } from '@/components/RoleProvider';

const PAGE_SIZE = 20;

/** Buka URL sementara (5 menit) foto identitas; aksesnya tercatat di audit log. */
async function openDocument(id: string, kind: 'ktp' | 'selfie') {
  const w = window.open('', '_blank');
  try {
    const { url } = await api<{ url: string }>(`/tenants/${id}/documents/${kind}`);
    if (w) w.location.href = url;
    else window.location.href = url;
  } catch (e) {
    w?.close();
    alert(errorMessage(e));
  }
}

/** Buat password portal baru dan kirim ke email penghuni. */
function PortalPasswordButton({ t, onDone }: { t: TenantDetail; onDone: (msg: string) => void }) {
  const qc = useQueryClient();
  const send = useMutation({
    mutationFn: () => api<{ email: string }>(`/tenants/${t.id}/portal-password`, { method: 'POST' }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['tenant', t.id] });
      onDone(`Password portal baru dikirim ke ${r.email}. Password lama tidak berlaku lagi.`);
    },
    onError: (e) => onDone(errorMessage(e)),
  });
  return (
    <button className="btn sm" disabled={send.isPending} onClick={() => confirm(`Kirim password portal baru ke ${t.email}? Password lama tidak berlaku lagi.`) && send.mutate()}>
      {send.isPending ? 'Mengirim…' : t.portalAccess ? 'Kirim ulang password portal' : 'Kirim password portal'}
    </button>
  );
}

function EditForm({ t, onDone }: { t: TenantDetail; onDone: (msg: string) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ fullName: t.fullName, phone: t.phone, email: t.email ?? '', emergencyName: t.emergencyName ?? '', emergencyPhone: t.emergencyPhone ?? '', nik: '' });
  const [ktp, setKtp] = useState<string>();
  const [selfie, setSelfie] = useState<string>();
  const [error, setError] = useState('');
  const save = useMutation({
    mutationFn: () =>
      api<{ portalPasswordSent: boolean; mailError?: string }>(`/tenants/${t.id}`, {
        method: 'PATCH',
        body: {
          fullName: f.fullName,
          phone: f.phone,
          email: f.email.trim() || null,
          emergencyName: f.emergencyName || null,
          emergencyPhone: f.emergencyPhone || null,
          ...(f.nik ? { nik: f.nik } : {}),
          ...(ktp ? { ktpPhotoId: ktp } : {}),
          ...(selfie ? { selfiePhotoId: selfie } : {}),
        },
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['tenants'] });
      void qc.invalidateQueries({ queryKey: ['tenant', t.id] });
      onDone(`Data ${f.fullName} disimpan.${r.portalPasswordSent ? ` Password portal dikirim ke ${f.email.trim().toLowerCase()}.` : r.mailError ? ` PERHATIAN: password portal gagal dikirim ke ${f.email.trim().toLowerCase()} (${r.mailError}).` : ''} Tercatat di audit log.`);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
      <h2>Edit data tenant</h2>
      <label className="field">Nama lengkap<input value={f.fullName} onChange={set('fullName')} /></label>
      <label className="field">No. HP<input inputMode="tel" value={f.phone} onChange={set('phone')} /></label>
      <label className="field">
        Email (login portal)
        <input type="email" value={f.email} onChange={set('email')} placeholder="nama@email.com" />
        <span className="small muted">Email baru otomatis menerima password portal baru. Dikosongkan = akses portal dicabut.</span>
      </label>
      <label className="field">Kontak darurat (nama)<input value={f.emergencyName} onChange={set('emergencyName')} /></label>
      <label className="field">Kontak darurat (no. HP)<input inputMode="tel" value={f.emergencyPhone} onChange={set('emergencyPhone')} /></label>
      <label className="field">
        NIK baru (kosongkan bila tidak diubah)
        <input inputMode="numeric" maxLength={16} value={f.nik} onChange={(e) => setF((x) => ({ ...x, nik: e.target.value.replace(/\D/g, '') }))} placeholder={t.nikMasked} />
      </label>
      <FileUpload label="Ganti foto KTP" purpose="ktp" capture="environment" onChange={(ids) => setKtp(ids[0])} />
      <FileUpload label="Ganti foto diri" purpose="selfie" capture="user" onChange={(ids) => setSelfie(ids[0])} />
      {error && <div className="alert red small" role="alert">{error}</div>}
      <div className="row">
        <button className="btn primary sm" disabled={save.isPending} onClick={() => (f.nik && f.nik.length !== 16 ? setError('NIK harus 16 digit.') : save.mutate())}>
          {save.isPending ? 'Menyimpan…' : 'Simpan'}
        </button>
        <button className="btn sm" onClick={() => onDone('')}>Batal</button>
      </div>
    </div>
  );
}

/** S3-03: Owner/Super Admin langsung; staff mengajukan dengan bukti. */
function BlacklistForm({ t, onDone }: { t: TenantDetail; onDone: (msg: string) => void }) {
  const qc = useQueryClient();
  const direct = t.blacklistMode === 'DIRECT';
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState<string[]>([]);
  const [error, setError] = useState('');
  const save = useMutation({
    mutationFn: () => api<{ status: string; approval: { number: string } | null }>(`/tenants/${t.id}/blacklist`, { method: 'POST', body: { reason, ...(evidence.length ? { attachmentIds: evidence } : {}) } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['tenants'] });
      void qc.invalidateQueries({ queryKey: ['tenant', t.id] });
      onDone(r.approval ? `Pengajuan blacklist ${t.fullName} dikirim ke Owner (${r.approval.number}).` : `${t.fullName} dimasukkan ke blacklist. Tercatat di audit log.`);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const submit = () => {
    if (reason.trim().length < 10) return setError('Alasan minimal 10 karakter.');
    if (!direct && !evidence.length) return setError('Lampirkan minimal satu bukti (foto/dokumen).');
    setError('');
    save.mutate();
  };
  return (
    <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
      <h2>{direct ? 'Blacklist tenant' : 'Ajukan blacklist ke Owner'}</h2>
      <label className="field">
        Alasan
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: merusak fasilitas dan menunggak 3 bulan." />
      </label>
      {!direct && <FileUpload label="Bukti (foto/dokumen)" purpose="approval_attachment" accept="image/*,application/pdf" multiple min={1} onChange={setEvidence} />}
      {error && <div className="alert red small" role="alert">{error}</div>}
      <div className="row">
        <button className="btn danger sm" disabled={save.isPending} onClick={submit}>
          {save.isPending ? 'Mengirim…' : direct ? 'Blacklist sekarang' : 'Kirim pengajuan'}
        </button>
        <button className="btn sm" onClick={() => onDone('')}>Batal</button>
      </div>
    </div>
  );
}

const EVENT_STYLE: Record<HistoryEventType, { icon: string; color: string }> = {
  CONTRACT: { icon: '📄', color: 'var(--ink)' },
  SIGNED: { icon: '✍️', color: 'var(--ink)' },
  CANCELLED: { icon: '✕', color: 'var(--red)' },
  CHECKIN: { icon: '🔑', color: 'var(--green)' },
  CHECKOUT: { icon: '🚪', color: 'var(--wood)' },
  DEPOSIT: { icon: '💰', color: 'var(--wood)' },
  PAYMENT: { icon: '✓', color: 'var(--green)' },
  PAYMENT_REJECTED: { icon: '!', color: 'var(--red)' },
  TICKET: { icon: '🔧', color: 'var(--ink-2)' },
};

/** S8-06.2: riwayat kontrak, kamar, pembayaran, keluhan, dan check-in/out dalam satu timeline. */
function HistoryTimeline({ id }: { id: string }) {
  const q = useTenantHistory(id);
  const [all, setAll] = useState(false);
  if (q.isPending) return <Loading rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const { summary, events } = q.data;
  const shown = all ? events : events.slice(0, 12);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="small muted">
        {summary.contracts} kontrak · kamar {summary.rooms.join(', ') || '—'} · dibayar {rupiah(summary.paidTotal)} · {summary.tickets} keluhan
      </div>
      {events.length === 0 && <p className="small muted" style={{ margin: 0 }}>Belum ada riwayat.</p>}
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {shown.map((e, i) => {
          const st = EVENT_STYLE[e.type];
          const body = (
            <>
              <b style={{ color: st.color }}>{e.title}</b>
              <span className="muted" style={{ display: 'block' }}>{dateTimeWib(e.at)} · {e.property.name.replace('Kost Living ', '')} · {e.detail}</span>
            </>
          );
          return (
            <li key={`${e.type}-${e.at}-${i}`} className="small row" style={{ gap: 8, alignItems: 'flex-start' }}>
              <span aria-hidden="true" style={{ width: 20, textAlign: 'center' }}>{st.icon}</span>
              {e.link ? <Link href={e.link} style={{ color: 'inherit', textDecoration: 'none' }}>{body}</Link> : <span>{body}</span>}
            </li>
          );
        })}
      </ol>
      {events.length > 12 && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(!all)}>{all ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${events.length})`}</button>}
    </div>
  );
}

function TenantPanel({ id }: { id: string }) {
  const q = useTenant(id);
  const [mode, setMode] = useState<'view' | 'edit' | 'blacklist'>('view');
  const [msg, setMsg] = useState('');
  const [history, setHistory] = useState(false);
  useEffect(() => {
    setMode('view');
    setMsg('');
    setHistory(false);
  }, [id]);
  if (q.isPending) return <aside className="card"><Loading rows={5} /></aside>;
  if (q.error) return <aside className="card"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></aside>;
  const t = q.data;
  const c = t.currentContract;
  const done = (m: string) => {
    setMode('view');
    setMsg(m);
  };
  return (
    <aside className="card stack" aria-label="Detail tenant">
      <div className="row">
        <div className="avatar" style={{ width: 52, height: 52, fontSize: 18 }} aria-hidden="true">{t.fullName[0]}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontSize: 18, overflowWrap: 'anywhere' }}>{t.fullName}</h2>
          <div className="small muted">{c ? `Kamar ${c.room.number} · ${c.property.name}` : (t.property?.name ?? 'Belum ada kontrak')}</div>
        </div>
      </div>
      <dl className="dl">
        <dt>NIK</dt><dd>{t.nikMasked}</dd>
        <dt>No. HP</dt><dd>{t.phone}</dd>
        <dt>Email portal</dt><dd>{t.email ? <>{t.email}{!t.portalAccess && <span className="small muted"> · belum ada password</span>}</> : <span className="muted">— (belum bisa masuk portal)</span>}</dd>
        <dt>Kontak darurat</dt><dd>{t.emergencyName ? `${t.emergencyName}${t.emergencyPhone ? ` · ${t.emergencyPhone}` : ''}` : '—'}</dd>
        <dt>Status</dt><dd><Badge s={TENANT_STATUS_UI[t.status]} /></dd>
        {t.status === 'BLACKLISTED' && <><dt>Alasan blacklist</dt><dd>{t.blacklistReason ?? '—'}</dd></>}
        <dt>Tagihan terbuka</dt><dd>{t.outstanding.count ? `${rupiah(t.outstanding.total)} (${t.outstanding.count} invoice)` : 'Tidak ada'}</dd>
        <dt>Dokumen</dt>
        <dd className="row" style={{ gap: 6 }}>
          {t.hasKtpPhoto ? <button className="btn sm" onClick={() => void openDocument(t.id, 'ktp')}>Lihat KTP</button> : <span className="small muted">KTP belum ada</span>}
          {t.hasSelfiePhoto && <button className="btn sm" onClick={() => void openDocument(t.id, 'selfie')}>Foto diri</button>}
        </dd>
      </dl>
      {t.pendingBlacklist && <div className="alert small">Pengajuan blacklist {t.pendingBlacklist.number} menunggu keputusan Owner.</div>}
      {mode === 'view' && (
        <div className="row">
          {t.canEdit && <button className="btn sm" onClick={() => setMode('edit')}>Edit data</button>}
          {t.canEdit && t.email && t.status !== 'BLACKLISTED' && <PortalPasswordButton t={t} onDone={done} />}
          {t.blacklistMode && !t.pendingBlacklist && (
            <button className="btn sm danger" onClick={() => setMode('blacklist')}>{t.blacklistMode === 'DIRECT' ? 'Blacklist' : 'Ajukan blacklist'}</button>
          )}
        </div>
      )}
      {mode === 'edit' && <EditForm t={t} onDone={done} />}
      {mode === 'blacklist' && <BlacklistForm t={t} onDone={done} />}
      {msg && <div className="alert ok small" role="status">{msg}</div>}
      <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12, gap: 8 }}>
        <div className="row between">
          <h2>{history ? 'Riwayat lengkap' : 'Riwayat kontrak'}</h2>
          <button className="btn sm" aria-pressed={history} onClick={() => setHistory(!history)}>{history ? 'Kontrak saja' : 'Riwayat'}</button>
        </div>
        {history && <HistoryTimeline id={t.id} />}
        {!history && t.contracts.length === 0 && <p className="small muted" style={{ margin: 0 }}>Belum ada kontrak.</p>}
        {!history && t.contracts.map((k) => (
          <Link key={k.id} href={`/booking?k=${k.id}`} className="row between small" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 6 }}>
            <span><b>{k.number}</b><br /><span className="muted">Kamar {k.room.number} · {k.room.property.name} · {dmy(k.startDate)} s/d {dmy(k.endDate)}</span></span>
            <Badge s={CONTRACT_BADGE[k.status]} label={CONTRACT_STATUS_LABEL[k.status]} />
          </Link>
        ))}
      </div>
    </aside>
  );
}

export default function Tenant() {
  const { def, can } = useRole();
  const params = useSearchParams();
  const props = useProperties();
  const code = params.get('p') ?? 'all';
  const sel = code !== 'all' && def.scope.includes(code) ? code : 'all';
  const propertyId = props.data?.find((p) => p.code === sel)?.id;
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<ApiTenantStatus | ''>('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string>();
  const [created, setCreated] = useState('');
  const [mailWarn, setMailWarn] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(qInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [qInput]);
  useEffect(() => setPage(1), [status, sel]);

  const list = useTenants({ q: q || undefined, status, property: propertyId, page, pageSize: PAGE_SIZE });
  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  // ?t= dari pencarian global: tenant itu tetap terpilih walau tidak ada di halaman daftar ini.
  const pinned = params.get('t') ?? undefined;
  useEffect(() => {
    if (pinned) setSelected(pinned);
  }, [pinned]);
  useEffect(() => {
    if (items.length && !items.some((t) => t.id === selected) && selected !== pinned) setSelected(items[0].id);
  }, [items, selected, pinned]);

  const options = (props.data ?? []).map((p) => ({ id: p.code, name: p.name }));
  const createProps = (props.data ?? []).filter((p) => can('tenant.create', p.code)).map((p) => ({ id: p.id, name: p.name }));
  const meta = list.data?.meta;

  return (
    <>
      <PageHead title="Tenant" sub={meta ? `${meta.total} tenant${status ? ` · ${TENANT_STATUS_UI[status].replace('_', ' ')}` : ''}${sel !== 'all' ? ` · ${options.find((o) => o.id === sel)?.name}` : ''}` : 'Memuat…'}>
        <PropertyFilter options={options} value={sel} />
        {createProps.length ? <a className="btn primary" href="#daftar">+ Daftarkan tenant</a> : <span className="readonly">Mode lihat · {def.label}</span>}
      </PageHead>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 stack">
          <div className="row">
            <label className="field" style={{ flex: '1 1 220px' }}>Cari<input type="search" value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Nama, NIK, 4 digit akhir NIK, atau no. HP" /></label>
            <label className="field">
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value as ApiTenantStatus | '')}>
                <option value="">Semua</option>
                {TENANT_STATUSES.map((s) => <option key={s} value={s}>{TENANT_STATUS_UI[s].replace('_', ' ')}</option>)}
              </select>
            </label>
          </div>
          {list.isPending ? <Loading /> : list.error ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : items.length === 0 ? (
            <EmptyState title="Tidak ada tenant yang cocok." hint="Ubah kata kunci atau filter status." />
          ) : (
            <div className="table-wrap" style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}>
              <table>
                <thead><tr><th>Nama</th><th>Kamar</th><th>Properti</th><th>Kontrak s/d</th><th>Status</th><th>Tagihan</th></tr></thead>
                <tbody>
                  {items.map((x) => (
                    <tr key={x.id} className={'click' + (x.id === selected ? ' sel' : '')} onClick={() => setSelected(x.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSelected(x.id)}>
                      <td style={{ fontWeight: 600, maxWidth: 240, overflowWrap: 'anywhere' }}>{x.fullName}<div className="small muted">{x.nikMasked.slice(-8)}</div></td>
                      <td>{x.currentContract?.room.number ?? '—'}</td>
                      <td>{(x.currentContract?.property ?? x.property)?.name.replace('Kost Living ', '') ?? '—'}</td>
                      <td>{x.currentContract ? dmy(x.currentContract.endDate) : '—'}</td>
                      <td><Badge s={TENANT_STATUS_UI[x.status]} /></td>
                      <td className="small">{x.outstanding.count ? rupiah(x.outstanding.total) : 'Lunas'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {meta && meta.totalPages > 1 && (
            <div className="row between small">
              <span className="muted">Halaman {meta.page} dari {meta.totalPages}</span>
              <div className="row">
                <button className="btn sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</button>
                <button className="btn sm" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>Berikutnya</button>
              </div>
            </div>
          )}
        </div>
        {selected ? <TenantPanel id={selected} /> : <aside className="card"><EmptyState title="Pilih tenant" hint="Detail tampil di sini." /></aside>}
      </section>
      {createProps.length > 0 && (
        <section id="daftar" className="card stack">
          <h2>Pendaftaran tenant baru</h2>
          <TenantForm
            properties={createProps}
            defaultPropertyId={propertyId}
            onCreated={(t, mail) => {
              setMailWarn(mail && !mail.sent ? `Password portal belum terkirim ke ${mail.email}: ${mail.error ?? 'galat SMTP'}. Setelah SMTP diperbaiki, klik “Kirim password portal” di detail tenant.` : '');
              setCreated(`${t.fullName} terdaftar.${mail?.sent ? ` Password portal dikirim ke ${mail.email}.` : ''} Lanjutkan booking dari menu Booking & Kontrak.`);
              setSelected(t.id);
            }}
          />
          {created && <div className="alert ok small" role="status">{created}</div>}
          {mailWarn && <div className="alert red small" role="alert">{mailWarn}</div>}
          <p className="small muted" style={{ margin: 0 }}>Di HP, kolom foto langsung membuka kamera. NIK dicek ke seluruh properti saat 16 digit selesai diketik.</p>
        </section>
      )}
    </>
  );
}
