'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import {
  METER_LABEL,
  ROOM_STATUSES,
  STATUS_UI,
  useProperties,
  useRoom,
  useRooms,
  type ApiRoomStatus,
  type PropertySummary,
  type RoomItem,
} from '@/lib/api/property';
import { dateTimeWib, rupiah } from '@/lib/format';
import { Badge, PageHead, roomColors } from '@/components/ui';
import { QueryState } from '@/components/states';
import { MoneyInput } from '@/components/property/fields';
import { useRole } from '@/components/RoleProvider';
import { FacilityList } from '@/components/room/facilities';
import { RoomPhotos } from '@/components/room/Gallery';

const todayWib = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const dmy = (iso: string) => iso.split('-').reverse().join('-');
const PRICE_STATUS: Record<string, string> = { APPLIED: 'Berlaku', SCHEDULED: 'Terjadwal', PENDING_APPROVAL: 'Menunggu approval', REJECTED: 'Ditolak', CANCELLED: 'Dibatalkan' };

/** S2-06: dropdown hanya berisi status tujuan yang valid dari API. */
function StatusPanel({ room, onDone }: { room: RoomItem; onDone: (msg: string) => void }) {
  const qc = useQueryClient();
  const [to, setTo] = useState<ApiRoomStatus | ''>(room.allowedTransitions[0] ?? '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    setTo(room.allowedTransitions[0] ?? '');
    setReason('');
    setError('');
  }, [room.id, room.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useMutation({
    mutationFn: () => api<RoomItem>(`/rooms/${room.id}/status`, { method: 'POST', body: { to, reason } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['rooms', room.propertyId] });
      void qc.invalidateQueries({ queryKey: ['room', room.id] });
      void qc.invalidateQueries({ queryKey: ['properties'] });
      onDone(`Kamar ${r.number} diubah ke ${STATUS_UI[r.status]}. Tercatat di audit log.`);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const submit = () => {
    if (reason.trim().length < 3) return setError('Isi alasan perubahan status terlebih dahulu.');
    setError('');
    save.mutate();
  };
  return (
    <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
      <h2>Ubah status manual</h2>
      {room.allowedTransitions.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>Status {STATUS_UI[room.status]} hanya berubah otomatis lewat booking, check-in, atau check-out.</p>
      ) : (
        <>
          <label className="field">Status baru
            <select value={to} onChange={(e) => setTo(e.target.value as ApiRoomStatus)}>
              {room.allowedTransitions.map((s) => <option key={s} value={s}>{STATUS_UI[s]}</option>)}
            </select>
          </label>
          <label className="field">Alasan (wajib)<input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: AC rusak, menunggu teknisi" /></label>
          {error && <div className="alert red small" role="alert">{error}</div>}
          <button className="btn primary" disabled={save.isPending} onClick={submit}>Simpan perubahan</button>
        </>
      )}
    </div>
  );
}

/** S2-08: Owner menyimpan langsung; peran lain mengajukan ke Owner. */
function PricePanel({ room, owner, onDone }: { room: RoomItem; owner: boolean; onDone: (msg: string) => void }) {
  const qc = useQueryClient();
  const [monthly, setMonthly] = useState<number | null>(null);
  const [daily, setDaily] = useState<number | null>(null);
  const [date, setDate] = useState(todayWib());
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    setMonthly(null);
    setDaily(null);
    setReason('');
    setError('');
  }, [room.id]);
  const save = useMutation({
    mutationFn: () =>
      api<{ status: string; approval: { number: string } | null }>(`/rooms/${room.id}/price-changes`, {
        method: 'POST',
        body: { newMonthly: monthly, newDaily: daily ?? undefined, effectiveDate: date, reason },
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['rooms', room.propertyId] });
      void qc.invalidateQueries({ queryKey: ['room', room.id] });
      void qc.invalidateQueries({ queryKey: ['approvals'] });
      setMonthly(null);
      setDaily(null);
      setReason('');
      onDone(
        r.approval
          ? `Perubahan harga kamar ${room.number} diajukan ke Owner (${r.approval.number}).`
          : r.status === 'APPLIED'
            ? `Harga kamar ${room.number} menjadi ${rupiah(monthly ?? 0)} untuk kontrak baru.`
            : `Harga kamar ${room.number} menjadi ${rupiah(monthly ?? 0)} mulai ${dmy(date)}.`,
      );
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const submit = () => {
    if (!monthly || monthly < 100_000) return setError('Harga bulanan minimal Rp 100.000.');
    if (date < todayWib()) return setError('Tanggal berlaku tidak boleh sebelum hari ini.');
    if (reason.trim().length < 3) return setError('Tulis alasan perubahan harga.');
    setError('');
    save.mutate();
  };
  if (room.pendingPrice)
    return (
      <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        <h2>Perubahan harga</h2>
        <div className="alert small" role="status">
          Harga baru {rupiah(room.pendingPrice.newMonthly)} berlaku {dmy(room.pendingPrice.effectiveDate)}
          {room.pendingPrice.approval?.status === 'PENDING' ? ` · menunggu persetujuan (${room.pendingPrice.approval.number})` : ' · terjadwal'}.
        </div>
      </div>
    );
  return (
    <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
      <h2>{owner ? 'Ubah harga kamar' : 'Ajukan perubahan harga'}</h2>
      <p className="small muted" style={{ margin: 0 }}>Berlaku untuk kontrak baru. Kontrak yang sedang berjalan tetap memakai harga lama.</p>
      <div className="grid g2">
        <MoneyInput label="Harga bulanan baru" value={monthly} nullable placeholder={room.monthlyPrice.toLocaleString('id-ID')} onChange={setMonthly} />
        <MoneyInput label="Harga harian baru" value={daily} nullable placeholder={`${room.dailyPrice.toLocaleString('id-ID')} (tetap)`} onChange={setDaily} />
      </div>
      <label className="field">Berlaku mulai<input type="date" min={todayWib()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label className="field">Alasan<input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: penyesuaian harga pasar" /></label>
      {error && <div className="alert red small" role="alert">{error}</div>}
      <button className="btn" disabled={save.isPending} onClick={submit}>{owner ? 'Simpan harga' : 'Ajukan ke Owner'}</button>
    </div>
  );
}

function RoomHistory({ id }: { id: string }) {
  const detail = useRoom(id);
  if (!detail.data) return null;
  const { statusHistory, priceHistory } = detail.data;
  return (
    <>
      <details className="small">
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Riwayat status ({statusHistory.length})</summary>
        <ul className="stack" style={{ paddingLeft: 18, gap: 4 }}>
          {statusHistory.map((h) => <li key={h.id}>{dateTimeWib(h.at)} · {STATUS_UI[h.from]} → {STATUS_UI[h.to]} · {h.user}: {h.reason}</li>)}
          {!statusHistory.length && <li className="muted">Belum ada perubahan.</li>}
        </ul>
      </details>
      <details className="small">
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Riwayat harga ({priceHistory.length})</summary>
        <ul className="stack" style={{ paddingLeft: 18, gap: 4 }}>
          {priceHistory.map((h) => (
            <li key={h.id}>{rupiah(h.oldMonthly)} → {rupiah(h.newMonthly)} · berlaku {dmy(h.effectiveDate)} · {PRICE_STATUS[h.status]}{h.approval ? ` (${h.approval.number})` : ''}{h.createdBy ? ` · ${h.createdBy.name}` : ''}</li>
          ))}
          {!priceHistory.length && <li className="muted">Belum ada perubahan.</li>}
        </ul>
      </details>
    </>
  );
}

function Floorplan({ property, initial }: { property: PropertySummary; initial?: string }) {
  const { def, can } = useRole();
  const rooms = useRooms(property.id);
  const [sel, setSel] = useState<string | undefined>(initial);
  const [toast, setToast] = useState('');
  const list = useMemo(() => rooms.data ?? [], [rooms.data]);
  const floors = useMemo(() => [...new Set(list.map((r) => r.floor))].sort((a, b) => a - b), [list]);
  const room = list.find((r) => r.id === sel) ?? list[0];
  const notify = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(''), 3500);
  };

  return (
    <QueryState query={rooms} empty={{ when: (d) => d.length === 0, title: 'Belum ada kamar di properti ini', action: can('room.create', property.code) ? <Link className="btn primary" href={`/kamar/baru?p=${property.code}`}>+ Tambah kamar</Link> : undefined }}>
      {() => (
        <section className="grid g3" style={{ alignItems: 'start' }}>
          <div className="card span2 stack">
            <div className="row between" style={{ flexWrap: 'wrap' }}>
              <h2>Denah — {property.name}</h2>
              <div className="row small" style={{ gap: 12, flexWrap: 'wrap' }}>
                {ROOM_STATUSES.map((s) => (
                  <span key={s} className="row" style={{ gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: roomColors[STATUS_UI[s]].bg, border: `1px solid ${roomColors[STATUS_UI[s]].bd}` }} />{STATUS_UI[s]} {list.filter((r) => r.status === s).length}</span>
                ))}
              </div>
            </div>
            {floors.map((f) => (
              <div key={f} className="stack" style={{ gap: 8 }}>
                <div className="small muted" style={{ fontWeight: 600 }}>Lantai {f}</div>
                <div className="room-grid">
                  {list.filter((r) => r.floor === f).map((r) => {
                    const c = roomColors[STATUS_UI[r.status]];
                    return (
                      <button key={r.id} className={'room' + (r.id === room?.id ? ' sel' : '')} aria-pressed={r.id === room?.id} aria-label={`Kamar ${r.number}, ${STATUS_UI[r.status]}${r.occupant ? `, ${r.occupant.name}` : ''}`}
                        style={{ background: c.bg, borderColor: c.bd }} onClick={() => setSel(r.id)}>
                        <b>{r.number}</b><span>{r.status === 'MAINTENANCE' ? 'Maint.' : STATUS_UI[r.status]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          {room && (
            <aside className="card stack" aria-label="Detail kamar">
              <div className="row between"><h2 style={{ fontSize: 20 }}>Kamar {room.number}</h2><Badge s={STATUS_UI[room.status]} /></div>
              <RoomPhotos key={room.id} ids={room.photoIds} alt={`Kamar ${room.number}`} />
              <dl className="dl">
                <dt>Tipe</dt><dd>{room.roomType.name} · {room.area} m²</dd>
                <dt>Lantai</dt><dd>{room.floor}</dd>
                <dt>Harga bulanan</dt><dd style={{ fontWeight: 700 }}>{rupiah(room.monthlyPrice)}</dd>
                <dt>Harga harian</dt><dd>{rupiah(room.dailyPrice)}</dd>
                <dt>Listrik</dt><dd>{METER_LABEL[room.meterType]}{room.meterNo ? ` · ${room.meterNo}` : ''}</dd>
                <dt>{room.occupant?.status === 'RUNNING' ? 'Penghuni' : 'Booking'}</dt>
                <dd>{room.occupant ? <>{room.occupant.name}<span className="small muted" style={{ display: 'block' }}>{room.occupant.contractNumber} · {dmy(room.occupant.startDate)} s.d. {dmy(room.occupant.endDate)}</span></> : '—'}</dd>
              </dl>
              <div className="stack" style={{ gap: 8 }}>
                <div className="row between"><span className="small" style={{ fontWeight: 600, color: 'var(--ink-2)' }}>Fasilitas</span>
                  {can('room.create', property.code) && <Link className="btn sm" href={`/kamar/${room.id}/ubah`}>Atur foto & fasilitas</Link>}</div>
                <FacilityList items={room.facilities} />
              </div>
              {can('room.status', property.code) && <StatusPanel room={room} onDone={notify} />}
              {can('room.price', property.code) && <PricePanel room={room} owner={def.id === 'owner'} onDone={notify} />}
              <RoomHistory id={room.id} />
            </aside>
          )}
          {toast && <div className="toast" role="status">{toast}</div>}
        </section>
      )}
    </QueryState>
  );
}

export default function Kamar() {
  const { def, can } = useRole();
  const params = useSearchParams();
  const props = useProperties();
  const [code, setCode] = useState(params.get('p') ?? '');
  const urlCode = params.get('p');
  // ?p=&r= dari pencarian global / dashboard: buka properti dan kamar itu.
  useEffect(() => {
    if (urlCode) setCode(urlCode);
  }, [urlCode]);
  const property = props.data?.find((p) => p.code === code) ?? props.data?.[0];

  return (
    <>
      <PageHead title="Kamar" sub="Denah status kamar per lantai. Status berubah otomatis dari booking, check-in, dan check-out.">
        {property && (can('room.create', property.code)
          ? <><Link href={`/kamar/atur?p=${property.code}`} className="btn">Pengaturan kamar</Link><Link href={`/kamar/baru?p=${property.code}`} className="btn primary">+ Tambah kamar</Link></>
          : <span className="readonly">{can('room.status', property.code) ? 'Tambah kamar: tidak diizinkan di properti ini' : `Mode lihat · ${def.label}`}</span>)}
      </PageHead>
      {params.get('dihapus') && <div className="alert ok small" role="status" style={{ marginBottom: 12 }}>Kamar {params.get('dihapus')} sudah dihapus dan tercatat di audit log.</div>}
      <QueryState query={props} empty={{ when: (d) => d.length === 0, title: 'Belum ada properti dalam cakupan Anda' }}>
        {(list) => (
          <>
            <div className="tabs" role="tablist" aria-label="Properti">
              {list.map((p) => (
                <button key={p.id} role="tab" aria-selected={property?.id === p.id} className={'tab' + (property?.id === p.id ? ' on' : '')} onClick={() => setCode(p.code)}>{p.name}</button>
              ))}
            </div>
            {property && <Floorplan key={`${property.id}-${params.get('r') ?? ''}`} property={property} initial={params.get('r') ?? undefined} />}
          </>
        )}
      </QueryState>
    </>
  );
}
