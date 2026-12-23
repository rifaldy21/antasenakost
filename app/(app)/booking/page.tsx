'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import { useProperties, useRooms, type PropertySummary } from '@/lib/api/property';
import {
  CONTRACT_BADGE,
  CONTRACT_STATUS_LABEL,
  dmy,
  todayWib,
  useContract,
  useContracts,
  useTenants,
  type ContractDetail,
  type ContractPreview,
} from '@/lib/api/tenant';
import { rupiah } from '@/lib/format';
import { Badge, PageHead } from '@/components/ui';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import { MoneyInput } from '@/components/property/fields';
import PropertyFilter from '@/components/PropertyFilter';
import TenantForm, { type PickedTenant } from '@/components/tenant/TenantForm';
import ContractPanel, { ContractSummaryBox, HoldCountdown } from '@/components/booking/ContractPanel';
import { useRole } from '@/components/RoleProvider';
import { inScope } from '@/lib/roles';
import Modal from '@/components/Modal';
import { FacilityList } from '@/components/room/facilities';
import { RoomCover } from '@/components/room/Gallery';
import RoomPreview from '@/components/room/RoomPreview';

const STEPS = ['Pilih kamar', 'Data tenant', 'Detail kontrak', 'Tanda tangan'];
const OPEN_BOOKINGS = 'PENDING_APPROVAL,HOLD,AWAITING_SIGNATURE';
const LIVE_CONTRACTS = 'PENDING_APPROVAL,HOLD,AWAITING_SIGNATURE,ACTIVE,RUNNING';
const short = (name: string) => name.replace('Kost Living ', '');

/** FR-M5-11: kontrak berjalan yang berakhir ≤ 30 hari. Klik untuk perpanjang atau check-out (FR-M5-13). */
function ExpiringPanel({ propertyId }: { propertyId?: string }) {
  const q = useContracts({ expiring: 30, property: propertyId, pageSize: 20 });
  return (
    <aside className="card stack" aria-label="Kontrak akan habis">
      <h2>Kontrak habis ≤ 30 hari</h2>
      {q.isPending ? <Loading rows={2} /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : q.data.items.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>Tidak ada.</p>
      ) : (
        q.data.items.map((e) => (
          <Link key={e.id} href={`/booking?k=${e.id}`} scroll={false} className="row between small" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 8, color: 'inherit', textDecoration: 'none' }}>
            <span>
              <b>{e.tenant.fullName}</b>
              <br />
              <span className="muted">
                Kamar {e.room.number} · {short(e.property.name)} · {dmy(e.endDate)}
                {e.renewal ? ` · diperpanjang (${CONTRACT_STATUS_LABEL[e.renewal.status]})` : e.renewalRequestedAt ? ` · penghuni mengajukan perpanjangan ${e.renewalRequestMonths} bulan` : ''}
              </span>
            </span>
            <span className="chip" style={{ background: e.daysLeft <= 7 ? '#fee2e2' : 'var(--sand)', color: e.daysLeft <= 7 ? '#991b1b' : 'var(--wood-dark)' }}>{e.daysLeft} hari</span>
          </Link>
        ))
      )}
    </aside>
  );
}

/** Booking yang belum ditandatangani: lanjutkan dari sini (mis. setelah booking fee dibayar). */
function OpenBookings({ propertyId, current, onOpen }: { propertyId?: string; current?: string; onOpen: (id: string) => void }) {
  const q = useContracts({ status: OPEN_BOOKINGS, property: propertyId, pageSize: 20 });
  return (
    <aside className="card stack" aria-label="Booking berjalan">
      <h2>Booking berjalan</h2>
      {q.isPending ? <Loading rows={2} /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : q.data.items.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>Tidak ada booking yang menunggu.</p>
      ) : (
        q.data.items.map((c) => (
          <button key={c.id} className="row between small" onClick={() => onOpen(c.id)} style={{ textAlign: 'left', background: c.id === current ? 'var(--sand)' : 'transparent', border: 0, borderBottom: '1px solid var(--row)', padding: '6px 4px', cursor: 'pointer', borderRadius: 6 }}>
            <span>
              <b>{c.tenant.fullName}</b> · Kamar {c.room.number}
              <br />
              <span className="muted">{c.status === 'HOLD' && c.holdUntil ? <HoldCountdown until={c.holdUntil} /> : c.pendingApproval ? `Approval ${c.pendingApproval.number}` : short(c.property.name)}</span>
            </span>
            <Badge s={CONTRACT_BADGE[c.status]} label={CONTRACT_STATUS_LABEL[c.status]} />
          </button>
        ))
      )}
    </aside>
  );
}

/** FR-M5-12: Owner (tanpa izin booking) melihat daftar kontrak. */
function ContractsView({ options, sel, propertyId, label, hasBookingPerm, initial }: { options: { id: string; name: string }[]; sel: string; propertyId?: string; label: string; hasBookingPerm: boolean; initial?: string }) {
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string | undefined>(initial);
  useEffect(() => {
    if (initial) setSelected(initial);
  }, [initial]);
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300);
    return () => clearTimeout(t);
  }, [qInput]);
  const list = useContracts({ status: LIVE_CONTRACTS, property: propertyId, q: q || undefined, pageSize: 50 });
  return (
    <>
      <PageHead title="Kontrak" sub={sel === 'all' ? 'Kontrak sewa di seluruh properti' : `Kontrak sewa di ${options.find((o) => o.id === sel)?.name}`}>
        <PropertyFilter options={options} value={sel} />
        <span className="readonly">Mode lihat{hasBookingPerm ? ' · tidak ada izin booking di properti ini' : ` · ${label}`}</span>
      </PageHead>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 stack">
          <label className="field">Cari<input type="search" value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Nama tenant, no. kontrak, atau no. kamar" /></label>
          {list.isPending ? <Loading /> : list.error ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : list.data.items.length === 0 ? (
            <EmptyState title="Belum ada kontrak." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Tenant</th><th>Kamar</th><th>Properti</th><th>Periode</th><th>Sewa</th><th>Status</th></tr></thead>
                <tbody>
                  {list.data.items.map((c) => (
                    <tr key={c.id} className={'click' + (c.id === selected ? ' sel' : '')} onClick={() => setSelected(c.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSelected(c.id)}>
                      <td style={{ fontWeight: 600 }}>{c.tenant.fullName}<div className="small muted">{c.number}</div></td>
                      <td>{c.room.number}</td>
                      <td>{short(c.property.name)}</td>
                      <td className="small">{dmy(c.startDate)} s/d {dmy(c.endDate)}</td>
                      <td>{rupiah(c.monthlyRent)}</td>
                      <td><Badge s={CONTRACT_BADGE[c.status]} label={CONTRACT_STATUS_LABEL[c.status]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {list.data && list.data.meta.total > list.data.items.length && <p className="small muted" style={{ margin: 0 }}>Menampilkan {list.data.items.length} dari {list.data.meta.total} kontrak. Persempit dengan pencarian.</p>}
        </div>
        <div className="stack">
          {selected && <aside className="card"><ContractPanel id={selected} /></aside>}
          <ExpiringPanel propertyId={propertyId} />
        </div>
      </section>
    </>
  );
}

interface Terms {
  startDate: string;
  months: number;
  deposit: number | null;
  bookingFee: number;
  discount: number;
  dueDay: number | null;
  lateFeePerDay: number | null;
}

/** Draft booking (langkah 1–3, sebelum kontrak dibuat) disimpan di browser per pengguna. */
interface Draft {
  v: 1;
  savedAt: string;
  step: number;
  propId: string;
  roomId?: string;
  roomNumber?: string;
  tenant: PickedTenant | null;
  terms: Terms;
  note: string;
}
const draftKey = (uid: string) => `booking-draft:${uid}`;
function readDraft(uid: string): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(uid)) ?? 'null') as Draft | null;
    return d?.v === 1 ? d : null;
  } catch {
    return null;
  }
}
const writeDraft = (uid: string, d: Draft) => { try { localStorage.setItem(draftKey(uid), JSON.stringify(d)); } catch { /* storage penuh/diblokir */ } };
const clearDraft = (uid: string) => { try { localStorage.removeItem(draftKey(uid)); } catch { /* abaikan */ } };
const savedAtLabel = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

function Wizard({ bookable, options, sel, propertyId, initial }: { bookable: PropertySummary[]; options: { id: string; name: string }[]; sel: string; propertyId?: string; initial?: string }) {
  const { can, def } = useRole();
  const uid = def.uid ?? def.id;
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();
  const topRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(initial ? 3 : 0);
  const [contractId, setContractId] = useState<string | undefined>(initial);
  const [propId, setPropId] = useState(bookable[0].id);
  const [roomId, setRoomId] = useState<string>();
  const [previewId, setPreviewId] = useState<string>();
  const [tenant, setTenant] = useState<PickedTenant | null>(null);
  const [tq, setTq] = useState('');
  const [newTenant, setNewTenant] = useState(false);
  const [terms, setTerms] = useState<Terms>({ startDate: todayWib(), months: 12, deposit: null, bookingFee: 500_000, discount: 0, dueDay: null, lateFeePerDay: null });
  const [debounced, setDebounced] = useState(terms);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Draft | null>(null);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const [restoredMsg, setRestoredMsg] = useState('');
  const [mailWarn, setMailWarn] = useState('');

  useEffect(() => {
    if (!initial) setSaved(readDraft(uid));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  useEffect(() => {
    if (!bookable.some((p) => p.id === propId)) setPropId(bookable[0].id);
  }, [bookable, propId]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(terms), 350);
    return () => clearTimeout(t);
  }, [terms]);
  useEffect(() => {
    if (initial) {
      setContractId(initial);
      setStep(3);
    }
  }, [initial]);

  const rooms = useRooms(propId);
  const available = useMemo(() => (rooms.data ?? []).filter((r) => r.status === 'AVAILABLE'), [rooms.data]);
  const room = rooms.data?.find((r) => r.id === roomId);
  const previewRoom = available.find((r) => r.id === previewId);
  const prop = bookable.find((p) => p.id === propId)!;
  const tenants = useTenants({ q: tq.trim() || undefined, pageSize: 6 });
  const createProps = bookable.filter((p) => can('tenant.create', p.code)).map((p) => ({ id: p.id, name: p.name }));

  // Booking yang sedang diisi (belum jadi kontrak) dianggap draft.
  const dirty = step < 3 && (!!roomId || !!tenant);
  const draft = useCallback((): Draft => ({ v: 1, savedAt: new Date().toISOString(), step, propId, roomId, roomNumber: room?.number, tenant, terms, note }), [step, propId, roomId, room?.number, tenant, terms, note]);
  useEffect(() => {
    if (dirty) writeDraft(uid, draft());
  }, [dirty, draft, uid]);

  // Klik menu/tautan lain saat draft terisi → konfirmasi dulu.
  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(url.pathname + url.search + url.hash);
    };
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty]);

  const leave = (keep: boolean) => {
    if (!leaveTo) return;
    if (keep) writeDraft(uid, draft());
    else clearDraft(uid);
    const to = leaveTo;
    setLeaveTo(null);
    if (to === '/logout') window.location.href = to;
    else router.push(to);
  };

  const restore = (d: Draft) => {
    if (bookable.some((x) => x.id === d.propId)) setPropId(d.propId);
    setRoomId(d.roomId);
    setTenant(d.tenant);
    setTerms({ ...d.terms, startDate: d.terms.startDate < todayWib() ? todayWib() : d.terms.startDate });
    setNote(d.note);
    setStep(Math.min(d.step, d.tenant ? 2 : d.roomId ? 1 : 0));
    setSaved(null);
    setRestoredMsg(`Draft booking dilanjutkan${d.roomNumber ? ` · Kamar ${d.roomNumber}` : ''}${d.tenant ? ` · ${d.tenant.fullName}` : ''}.`);
  };
  const discard = () => {
    clearDraft(uid);
    setSaved(null);
  };

  // Kamar dari draft yang sudah tidak Available → kembali ke pilih kamar.
  useEffect(() => {
    if (!restoredMsg || !roomId || !rooms.data) return;
    if (!available.some((r) => r.id === roomId)) {
      setRoomId(undefined);
      setStep(0);
      setRestoredMsg('Kamar di draft sudah tidak tersedia. Silakan pilih kamar lain.');
    }
  }, [restoredMsg, roomId, rooms.data, available]);

  // Pindah langkah → tampilkan awal formulir, tidak perlu scroll.
  useEffect(() => {
    const el = topRef.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [step]);

  const body = (t: Terms) => ({
    roomId,
    tenantId: tenant?.id,
    startDate: t.startDate,
    months: t.months,
    bookingFee: t.bookingFee,
    discount: t.discount,
    ...(t.deposit !== null ? { deposit: t.deposit } : {}),
    ...(t.dueDay !== null ? { dueDay: t.dueDay } : {}),
    ...(t.lateFeePerDay !== null ? { lateFeePerDay: t.lateFeePerDay } : {}),
  });
  const preview = useQuery({
    queryKey: ['contract-preview', body(debounced)],
    queryFn: () => api<ContractPreview>('/contracts/preview', { method: 'POST', body: body(debounced) }),
    enabled: !!roomId && step >= 1 && step < 3 && /^\d{4}-\d{2}-\d{2}$/.test(debounced.startDate),
    placeholderData: (prev) => prev,
  });
  const p = preview.data;
  const contract = useContract(step === 3 ? contractId : undefined);

  const create = useMutation({
    mutationFn: () => api<ContractDetail>('/contracts', { method: 'POST', body: { ...body(terms), tenantId: tenant!.id, ...(note.trim() ? { note: note.trim() } : {}) } }),
    onSuccess: (c) => {
      qc.setQueryData(['contract', c.id], c);
      void qc.invalidateQueries({ queryKey: ['contracts'] });
      void qc.invalidateQueries({ queryKey: ['rooms', propId] });
      void qc.invalidateQueries({ queryKey: ['properties'] });
      clearDraft(uid);
      setRestoredMsg('');
      setContractId(c.id);
      setStep(3);
      router.replace(`${path}?${new URLSearchParams({ ...(sel !== 'all' ? { p: sel } : {}), k: c.id }).toString()}`);
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const openContract = (id: string) => {
    setContractId(id);
    setStep(3);
    router.replace(`${path}?${new URLSearchParams({ ...(sel !== 'all' ? { p: sel } : {}), k: id }).toString()}`);
  };
  const reset = () => {
    setStep(0);
    setContractId(undefined);
    setRoomId(undefined);
    setTenant(null);
    setNote('');
    setError('');
    setTerms((t) => ({ ...t, discount: 0 }));
    setRestoredMsg('');
    setSaved(readDraft(uid));
    router.replace(sel !== 'all' ? `${path}?p=${sel}` : path);
  };
  const canNext = step === 0 ? !!room : step === 1 ? !!tenant : false;
  const blockers = p ? [...p.problems, ...p.conflicts.map((c) => `Bentrok dengan ${c.number} (${dmy(c.startDate)} s/d ${dmy(c.endDate)}).`)] : [];

  return (
    <>
      <PageHead title="Booking & Kontrak" sub={`Booking tanpa bentrok, hold otomatis ${p?.holdHours ?? 24} jam, kontrak PDF siap ditandatangani`}>
        <PropertyFilter options={options} value={sel} />
      </PageHead>
      {bookable.length < options.length && sel === 'all' && <div className="alert small">Booking hanya bisa dibuat di {bookable.map((x) => short(x.name)).join(', ')}. Properti lain dalam mode lihat.</div>}
      <ol className="steps" aria-label="Langkah">
        {STEPS.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'on' : ''} aria-current={i === step ? 'step' : undefined}>{i < step ? '✓ ' : ''}{i + 1}. {s}</li>)}
      </ol>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 stack" ref={topRef} style={{ scrollMarginTop: 12 }}>
          {step < 3 && (
            <div className="row between wizard-nav">
              <button className="btn" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Kembali</button>
              {step === 0 && room && <span className="small" style={{ fontWeight: 600 }}>Kamar {room.number} dipilih · {rupiah(room.monthlyPrice)}/bulan</span>}
              {step === 1 && tenant && <span className="small" style={{ fontWeight: 600 }}>Tenant: {tenant.fullName}</span>}
              {step < 2 ? <button className="btn primary" disabled={!canNext} onClick={() => setStep((s) => s + 1)}>Lanjut</button> : <span />}
            </div>
          )}
          {saved && !dirty && step < 3 && (
            <div className="alert row between" role="status">
              <span>
                Ada draft booking tersimpan ({savedAtLabel(saved.savedAt)})
                {saved.roomNumber ? ` · Kamar ${saved.roomNumber}` : ''}
                {saved.tenant ? ` · ${saved.tenant.fullName}` : ''}.
              </span>
              <span className="row" style={{ gap: 6 }}>
                <button type="button" className="btn sm primary" onClick={() => restore(saved)}>Lanjutkan draft</button>
                <button type="button" className="btn sm" onClick={discard}>Buang</button>
              </span>
            </div>
          )}
          {restoredMsg && step < 3 && <div className="alert ok small" role="status">{restoredMsg}</div>}
          {step === 0 && (
            <>
              <div className="row between">
                <h2 style={{ margin: 0 }}>Pilih kamar yang tersedia · {short(prop.name)}</h2>
                {bookable.length > 1 && (
                  <select value={propId} onChange={(e) => { setPropId(e.target.value); setRoomId(undefined); }} aria-label="Properti">
                    {bookable.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                )}
              </div>
              {rooms.isPending ? <Loading /> : rooms.error ? <ErrorState error={rooms.error} onRetry={() => void rooms.refetch()} /> : available.length === 0 ? (
                <EmptyState title="Tidak ada kamar Available di properti ini." hint="Kamar Reserved, Occupied, Maintenance, dan Cleaning tidak bisa dibooking." />
              ) : (
                <div className="room-pick-grid">
                  {available.map((x) => {
                    const on = roomId === x.id;
                    return (
                      <article key={x.id} className={'room-pick' + (on ? ' on' : '')}>
                        <button type="button" className="room-pick-main" onClick={() => setRoomId(x.id)} aria-pressed={on} aria-label={`Pilih kamar ${x.number}`}>
                          <RoomCover id={x.photoIds[0]} alt={`Kamar ${x.number}`} />
                          {on && <span className="room-pick-check">✓ Dipilih</span>}
                          <span className="room-pick-body">
                            <span className="row between" style={{ alignItems: 'baseline' }}><b>Kamar {x.number}</b><span className="small muted">{x.roomType.name}</span></span>
                            <span className="small muted">Lantai {x.floor} · {x.area} m²{x.photoIds.length ? ` · ${x.photoIds.length} foto` : ''}</span>
                            <span className="room-pick-price">{rupiah(x.monthlyPrice)}<span className="small muted">/bulan</span></span>
                            {x.pendingPrice && <span className="small muted">Harga baru {rupiah(x.pendingPrice.newMonthly)} mulai {dmy(x.pendingPrice.effectiveDate)}</span>}
                          </span>
                        </button>
                        <div className="room-pick-foot">
                          <FacilityList items={x.facilities} limit={3} />
                          <button type="button" className="btn sm" onClick={() => setPreviewId(x.id)}>Lihat detail</button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}

          <Modal wide open={!!previewRoom} onClose={() => setPreviewId(undefined)} title={previewRoom ? `Detail kamar ${previewRoom.number}` : 'Detail kamar'}
            footer={previewRoom && (
              <>
                <button type="button" className="btn" onClick={() => setPreviewId(undefined)}>Tutup</button>
                <button type="button" className="btn primary" onClick={() => { setRoomId(previewRoom.id); setPreviewId(undefined); }}>{roomId === previewRoom.id ? '✓ Kamar dipilih' : 'Pilih kamar ini'}</button>
              </>
            )}>
            {previewRoom && <RoomPreview room={previewRoom} property={short(prop.name)} />}
          </Modal>

          {step === 1 && (
            <>
              <h2>Data tenant</h2>
              {tenant && (
                <div className={'alert row between ' + (tenant.blacklisted ? 'red' : 'ok')} role="status">
                  <span>
                    Tenant: <b>{tenant.fullName}</b>
                    {tenant.blacklisted ? ' — NIK masuk blacklist. Booking akan menunggu persetujuan Owner.' : ' — NIK terverifikasi, tidak masuk blacklist.'}
                  </span>
                  <button className="btn sm" onClick={() => setTenant(null)}>Ganti</button>
                </div>
              )}
              {mailWarn && <div className="alert red small" role="alert">{mailWarn}</div>}
              {!tenant && !newTenant && (
                <>
                  <label className="field">Cari tenant terdaftar<input type="search" value={tq} onChange={(e) => setTq(e.target.value)} placeholder="Nama, NIK lengkap, atau no. HP" /></label>
                  {tenants.isPending ? <Loading rows={2} /> : tenants.error ? <ErrorState error={tenants.error} /> : (
                    <div className="stack" style={{ gap: 6 }}>
                      {tenants.data.items.length === 0 && <p className="small muted" style={{ margin: 0 }}>Tidak ditemukan. Cek NIK lintas properti lewat pendaftaran baru.</p>}
                      {tenants.data.items.map((t) => (
                        <div key={t.id} className="row between small" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 6 }}>
                          <span><b>{t.fullName}</b> · {t.nikMasked.slice(-8)} · {t.phone}{t.currentContract ? ` · Kamar ${t.currentContract.room.number} ${short(t.currentContract.property.name)}` : ''}</span>
                          <span className="row" style={{ gap: 6 }}>
                            {t.status === 'BLACKLISTED' && <Badge s="Blacklisted" />}
                            <button className="btn sm" onClick={() => setTenant({ id: t.id, fullName: t.fullName, blacklisted: t.status === 'BLACKLISTED' })}>Pilih</button>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {createProps.length > 0 && <div><button className="btn" onClick={() => setNewTenant(true)}>+ Daftarkan tenant baru</button></div>}
                </>
              )}
              {!tenant && newTenant && (
                <>
                  <TenantForm
                    properties={createProps}
                    defaultPropertyId={propId}
                    onCreated={(t, mail) => { setTenant(t); setNewTenant(false); setMailWarn(mail && !mail.sent ? `Password portal belum terkirim ke ${mail.email}: ${mail.error ?? 'galat SMTP'}. Kirim ulang dari menu Tenant setelah SMTP diperbaiki.` : ''); }}
                    onUseExisting={(t) => { setTenant(t); setNewTenant(false); }}
                  />
                  <div><button className="btn sm" onClick={() => setNewTenant(false)}>Kembali ke pencarian</button></div>
                </>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <h2>Detail kontrak · Kamar {room?.number}</h2>
              <div className="grid g2">
                <label className="field">Tanggal mulai<input type="date" min={todayWib()} value={terms.startDate} onChange={(e) => setTerms((t) => ({ ...t, startDate: e.target.value }))} /></label>
                <label className="field">
                  Durasi
                  <select value={terms.months} onChange={(e) => setTerms((t) => ({ ...t, months: Number(e.target.value) }))}>
                    {[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m} bulan</option>)}
                  </select>
                </label>
                <label className="field">Sewa bulanan<input value={rupiah(room?.monthlyPrice ?? 0)} readOnly aria-readonly="true" /><span className="small muted">Mengikuti harga kamar, tidak bisa diubah.</span></label>
                <MoneyInput label="Deposit" value={terms.deposit ?? p?.terms.deposit ?? null} onChange={(v) => setTerms((t) => ({ ...t, deposit: v ?? 0 }))} hint="Default dari pengaturan properti" />
                <MoneyInput label="Booking fee" value={terms.bookingFee} onChange={(v) => setTerms((t) => ({ ...t, bookingFee: v ?? 0 }))} />
                <MoneyInput label="Diskon bulan pertama" value={terms.discount} onChange={(v) => setTerms((t) => ({ ...t, discount: v ?? 0 }))} hint={p ? `Batas tanpa approval: ${rupiah(p.discountCap)}` : undefined} />
                <label className="field">
                  Jatuh tempo
                  <select value={terms.dueDay ?? p?.terms.dueDay ?? 1} onChange={(e) => setTerms((t) => ({ ...t, dueDay: Number(e.target.value) }))}>
                    {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>Setiap tanggal {d}</option>)}
                  </select>
                </label>
                <MoneyInput label="Denda / hari" value={terms.lateFeePerDay ?? p?.terms.lateFeePerDay ?? null} onChange={(v) => setTerms((t) => ({ ...t, lateFeePerDay: v ?? 0 }))} />
              </div>
              {p?.needsApproval && (
                <div className="alert red" role="alert">
                  <b style={{ color: '#991b1b' }}>Perlu persetujuan Owner.</b> {p.approvalReasons.join(' ')} Kontrak berstatus Menunggu Approval sampai diputus.
                  <label className="field" style={{ marginTop: 8 }}>Catatan untuk Owner (opsional)<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: promo kontrak 12 bulan" /></label>
                </div>
              )}
              {blockers.length > 0 && <div className="alert red small" role="alert">{blockers.join(' ')}</div>}
              {error && <div className="alert red small" role="alert">{error}</div>}
              <div>
                <button className="btn primary" disabled={!p || blockers.length > 0 || create.isPending || preview.isFetching} onClick={() => { setError(''); create.mutate(); }}>
                  {create.isPending ? 'Menyimpan…' : p?.needsApproval ? 'Simpan & ajukan approval' : `Simpan booking (hold ${p?.holdHours ?? 24} jam)`}
                </button>
              </div>
            </>
          )}

          {step === 3 && contractId && <ContractPanel id={contractId} />}

          {step === 3 && (
            <div className="row between" style={{ marginTop: 8 }}>
              <button className="btn" onClick={reset}>+ Booking baru</button>
            </div>
          )}

          <Modal open={!!leaveTo} onClose={() => setLeaveTo(null)} title="Keluar dari booking?"
            footer={(
              <>
                <button type="button" className="btn" onClick={() => setLeaveTo(null)}>Batal</button>
                <button type="button" className="btn danger" onClick={() => leave(false)}>Keluar tanpa simpan</button>
                <button type="button" className="btn primary" onClick={() => leave(true)}>Ya, simpan ke draft</button>
              </>
            )}>
            <p style={{ margin: 0 }}>Yakin mau keluar dan simpan ke draft? Booking{room ? ` kamar ${room.number}` : ''}{tenant ? ` untuk ${tenant.fullName}` : ''} belum disimpan. Draft bisa dilanjutkan nanti dari menu Booking & Kontrak.</p>
          </Modal>
        </div>
        <div className="stack">
          <aside className="card stack" aria-label="Ringkasan kontrak">
            <h2>Ringkasan</h2>
            {step === 3 ? (
              contract.data ? <ContractSummaryBox s={contract.data.summary} /> : <Loading rows={3} />
            ) : (
              <>
                <div className="sum">
                  <span className="muted">Kamar</span><span>{room ? `${room.number} · ${short(prop.name)}` : '—'}</span>
                  <span className="muted">Tenant</span><span>{tenant?.fullName ?? '—'}</span>
                </div>
                {p && step >= 1 ? <ContractSummaryBox s={p.summary} /> : <p className="small muted" style={{ margin: 0 }}>Ringkasan biaya dihitung server setelah kamar dipilih.</p>}
              </>
            )}
          </aside>
          <OpenBookings propertyId={propertyId} current={contractId} onOpen={openContract} />
          <ExpiringPanel propertyId={propertyId} />
        </div>
      </section>
    </>
  );
}

export default function Booking() {
  const { def, can } = useRole();
  const params = useSearchParams();
  const props = useProperties();
  const code = params.get('p') ?? 'all';
  const sel = code !== 'all' && inScope(def, code) ? code : 'all';
  const k = params.get('k') ?? undefined;

  const title = can('booking.create') ? 'Booking & Kontrak' : 'Kontrak';
  if (props.isPending) return <><PageHead title={title} /><Loading /></>;
  if (props.error) return <><PageHead title={title} /><ErrorState error={props.error} onRetry={() => void props.refetch()} /></>;
  const all = props.data;
  const options = all.map((p) => ({ id: p.code, name: p.name }));
  const visible = sel === 'all' ? all : all.filter((p) => p.code === sel);
  const bookable = visible.filter((p) => can('booking.create', p.code));
  const propertyId = sel === 'all' ? undefined : visible[0]?.id;

  if (!bookable.length)
    return <ContractsView options={options} sel={sel} propertyId={propertyId} label={def.label} hasBookingPerm={can('booking.create')} initial={k} />;
  return <Wizard bookable={bookable} options={options} sel={sel} propertyId={propertyId} initial={k} />;
}
