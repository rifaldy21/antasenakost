'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import { METER_LABEL, useProperties, useRooms, useRoomTypes, type MeterType, type RoomType } from '@/lib/api/property';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { Loading } from '@/components/states';
import FileUpload from '@/components/FileUpload';
import { MoneyInput } from '@/components/property/fields';
import { RoomFacilityPicker } from '@/components/room/facilities';
import { useRole } from '@/components/RoleProvider';
import RoomNumberEditor, { roomNumberProblems } from '@/components/room/RoomNumberEditor';

const ROOM_NO = /^[A-Z0-9]{1,5}$/;
type Result = { created: { number: string }[]; monthlyPrice: number; priceApproval: string | null };

export default function TambahKamar() {
  const { can } = useRole();
  const qc = useQueryClient();
  const params = useSearchParams();
  const allProps = useProperties();
  const props = (allProps.data ?? []).filter((p) => can('room.create', p.code));
  const [code, setCode] = useState(params.get('p') ?? '');
  const prop = props.find((p) => p.code === code) ?? props[0];
  const types = useRoomTypes(prop?.id);
  const rooms = useRooms(prop?.id);

  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [no, setNo] = useState('');
  const [floor, setFloor] = useState(1);
  const [start, setStart] = useState(1);
  const [count, setCount] = useState(5);
  // Nomor hasil pola (lantai + urutan) yang diubah manual, per posisi. Direset bila lantai/urutan awal berubah.
  const [edits, setEdits] = useState<Record<number, string>>({});
  useEffect(() => setEdits({}), [floor, start]);
  const [typeId, setTypeId] = useState('');
  const [area, setArea] = useState(12);
  const [monthly, setMonthly] = useState(0);
  const [daily, setDaily] = useState(0);
  const [status, setStatus] = useState<'AVAILABLE' | 'MAINTENANCE' | 'CLEANING'>('AVAILABLE');
  const [meter, setMeter] = useState<MeterType>('TOKEN');
  const [meterNo, setMeterNo] = useState('');
  const [fac, setFac] = useState<string[]>(['AC', 'Kamar mandi dalam', 'Kasur single', 'Bantal & guling', 'Lemari', 'Meja kerja', 'Kursi']);
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Result | null>(null);

  const type = types.data?.find((t) => t.id === typeId);
  const pickType = (t: RoomType) => {
    setTypeId(t.id);
    setArea(t.defaultArea);
    setMonthly(t.defaultMonthly);
    setDaily(t.defaultDaily);
  };
  // Tipe pertama sebagai default saat properti berganti.
  useEffect(() => {
    const first = types.data?.[0];
    if (first && !types.data?.some((t) => t.id === typeId)) pickType(first);
  }, [types.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const existing = useMemo(() => new Set((rooms.data ?? []).map((r) => r.number)), [rooms.data]);
  const numbers = mode === 'single' ? (no ? [no] : []) : Array.from({ length: Math.max(0, Math.min(30, count)) }, (_, i) => edits[i] ?? `${floor}${String(start + i).padStart(2, '0')}`);
  const problems = useMemo(() => roomNumberProblems(numbers, existing), [numbers.join(','), existing]); // eslint-disable-line react-hooks/exhaustive-deps
  const dupes = numbers.filter((n) => existing.has(n));
  const priceChanged = !!type && (monthly !== type.defaultMonthly || daily !== type.defaultDaily);
  const needApproval = priceChanged && !!prop && !can('room.price', prop.code);

  const save = useMutation({
    mutationFn: () =>
      api<Result>('/rooms', {
        method: 'POST',
        body: { propertyId: prop!.id, floor, numbers, roomTypeId: typeId, area, monthlyPrice: monthly, dailyPrice: daily, facilities: fac, meterType: meter, meterNo: meter === 'INCLUDED' || !meterNo ? null : meterNo, status, photoIds },
      }),
    onSuccess: (r) => {
      setSaved(r);
      setNo('');
      void qc.invalidateQueries({ queryKey: ['rooms', prop!.id] });
      void qc.invalidateQueries({ queryKey: ['properties'] });
      void qc.invalidateQueries({ queryKey: ['room-types', prop!.id] });
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (allProps.isPending) return <Loading />;
  if (!prop) return <div className="alert red">Anda tidak punya izin menambah kamar di properti mana pun.</div>;

  const submit = () => {
    setSaved(null);
    if (!numbers.length) return setError('Isi nomor kamar.');
    if (numbers.some((n) => !ROOM_NO.test(n))) return setError('Nomor kamar 1–5 karakter, huruf atau angka saja (mis. 118, 118A, A1).');
    if (floor < 1 || floor > prop.floors) return setError(`${prop.name} hanya punya ${prop.floors} lantai.`);
    if (dupes.length) return setError(`Nomor ${dupes.join(', ')} sudah ada di ${prop.name}.`);
    if (new Set(numbers).size !== numbers.length) return setError('Ada nomor kamar yang ganda.');
    if (!typeId) return setError('Pilih tipe kamar.');
    if (monthly < 100_000) return setError('Harga bulanan minimal Rp 100.000.');
    if (meter !== 'INCLUDED' && meterNo && !/^\d{6,20}$/.test(meterNo)) return setError('No. meter 6–20 digit angka.');
    setError('');
    save.mutate();
  };

  return (
    <>
      <PageHead title="Tambah kamar" sub="Satu kamar atau beberapa sekaligus dalam satu lantai">
        <Link href={`/kamar?p=${prop.code}`} className="btn">Kembali ke denah</Link>
      </PageHead>
      {saved && (
        <div className="alert ok" role="status">
          Kamar {saved.created.map((r) => r.number).join(', ')} tersimpan di {prop.name} dengan status {status.toLowerCase()}.
          {saved.priceApproval ? ` Harga khusus diajukan ke Owner (${saved.priceApproval}); sementara memakai harga tipe ${rupiah(saved.monthlyPrice)}.` : ''}
        </div>
      )}
      {error && <div className="alert red" role="alert">{error}</div>}
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="span2 stack">
          <div className="card stack">
            <div className="grid g2">
              <label className="field">Properti<select value={prop.code} onChange={(e) => { setCode(e.target.value); setSaved(null); setTypeId(''); }}>{props.map((p) => <option key={p.id} value={p.code}>{p.name}</option>)}</select></label>
              <div className="field">Cara input
                <div className="tabs" role="tablist">
                  <button role="tab" aria-selected={mode === 'single'} className={'tab' + (mode === 'single' ? ' on' : '')} onClick={() => setMode('single')}>Satu kamar</button>
                  <button role="tab" aria-selected={mode === 'bulk'} className={'tab' + (mode === 'bulk' ? ' on' : '')} onClick={() => setMode('bulk')}>Banyak sekaligus</button>
                </div>
              </div>
            </div>
            <div className="grid g3">
              <label className="field">Lantai<input type="number" min={1} max={prop.floors} value={floor} onChange={(e) => setFloor(Number(e.target.value))} /></label>
              {mode === 'single' ? (
                <label className="field">Nomor kamar *<input value={no} maxLength={5} onChange={(e) => setNo(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ''))} placeholder={`${floor}11`} /></label>
              ) : (
                <>
                  <label className="field">Mulai dari urutan<input type="number" min={1} max={99} value={start} onChange={(e) => setStart(Number(e.target.value))} /></label>
                  <label className="field">Jumlah kamar (maks. 30)<input type="number" min={1} max={30} value={count} onChange={(e) => setCount(Math.min(30, Number(e.target.value)))} /></label>
                </>
              )}
            </div>
            {mode === 'bulk' && numbers.length > 0 && (
              <div className="stack" style={{ gap: 6 }}>
                <span className="small muted">Nomor bisa diubah satu per satu. Merah = format salah, ganda, atau sudah ada.</span>
                <RoomNumberEditor label="Nomor kamar baru" numbers={numbers} problems={problems}
                  onChange={(next) => setEdits(Object.fromEntries(next.map((n, i) => [i, n])))} />
              </div>
            )}
            {mode === 'single' && no && existing.has(no) && <span className="small" style={{ color: 'var(--red)' }}>Nomor {no} sudah ada di {prop.name}.</span>}
          </div>

          <div className="card stack">
            <h2>Tipe & harga</h2>
            {types.isPending ? <Loading rows={1} /> : (
              <div className="grid g3">
                {types.data?.map((t) => (
                  <button key={t.id} type="button" className={'role-card' + (typeId === t.id ? ' on' : '')} aria-pressed={typeId === t.id} onClick={() => pickType(t)}>
                    <span><b>{t.name}</b><span className="small muted" style={{ display: 'block' }}>{t.defaultArea} m² · {rupiah(t.defaultMonthly)}/bln</span></span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid g3">
              <label className="field">Luas (m²)<input type="number" min={4} value={area} onChange={(e) => setArea(Number(e.target.value))} /></label>
              <MoneyInput label="Harga bulanan" value={monthly} onChange={(v) => setMonthly(v ?? 0)} />
              <MoneyInput label="Harga harian" value={daily} onChange={(v) => setDaily(v ?? 0)} />
            </div>
            {needApproval && <div className="alert small">Harga berbeda dari harga tipe {type?.name}. Kamar tetap dibuat dengan harga tipe, harga khusus diajukan ke Owner.</div>}
          </div>

          <div className="card stack">
            <h2>Fasilitas kamar</h2>
            <RoomFacilityPicker value={fac} onChange={setFac} />
          </div>

          <div className="card stack">
            <h2>Listrik, status & foto</h2>
            <div className="grid g3">
              <label className="field">Jenis meter listrik<select value={meter} onChange={(e) => setMeter(e.target.value as MeterType)}>{(Object.keys(METER_LABEL) as MeterType[]).map((m) => <option key={m} value={m}>{METER_LABEL[m]}</option>)}</select></label>
              <label className="field">No. meter / ID pelanggan<input value={meterNo} inputMode="numeric" onChange={(e) => setMeterNo(e.target.value.replace(/\D/g, ''))} disabled={meter === 'INCLUDED'} /></label>
              <label className="field">Status awal<select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="AVAILABLE">Available</option><option value="MAINTENANCE">Maintenance</option><option value="CLEANING">Cleaning</option></select></label>
            </div>
            <FileUpload label="Foto kamar" purpose="room_photo" multiple onChange={setPhotoIds} />
          </div>
          <div className="row">
            <button className="btn primary" disabled={save.isPending} onClick={submit}>{save.isPending ? 'Menyimpan…' : `Simpan ${numbers.length > 1 ? `${numbers.length} kamar` : 'kamar'}`}</button>
            <Link href={`/kamar?p=${prop.code}`} className="btn">Batal</Link>
          </div>
        </div>

        <aside className="card stack" style={{ position: 'sticky', top: 16 }} aria-label="Ringkasan kamar">
          <h2>Ringkasan</h2>
          <div className="sum">
            <span className="muted">Properti</span><span>{prop.name.replace('Kost Living ', '')}</span>
            <span className="muted">Nomor</span><span>{numbers.length ? numbers.join(', ') : '—'}</span>
            <span className="muted">Tipe</span><span>{type?.name ?? '—'} · {area} m²</span>
            <span className="muted">Bulanan</span><span>{rupiah(monthly)}</span>
            <span className="muted">Harian</span><span>{rupiah(daily)}</span>
            <span className="muted">Listrik</span><span>{METER_LABEL[meter]}</span>
            <span className="muted">Fasilitas</span><span>{fac.length} item</span>
            <span className="muted">Status awal</span><span>{status.charAt(0) + status.slice(1).toLowerCase()}</span>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Kamar yang ada sekarang: {rooms.data?.length ?? '…'} dari kapasitas {prop.roomCapacity}.</p>
        </aside>
      </section>
    </>
  );
}
