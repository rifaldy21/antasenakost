'use client';
import type { ReactNode } from 'react';
import { parseRupiah, type PropertySettings } from '@/lib/api/property';

/** Input Rupiah berformat 1.500.000. `nullable` = kosong berarti "tidak diatur" (null). */
export function MoneyInput({
  label,
  value,
  onChange,
  nullable,
  placeholder,
  hint,
}: {
  label: ReactNode;
  value: number | null;
  onChange: (v: number | null) => void;
  nullable?: boolean;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <label className="field">
      {label}
      <input
        inputMode="numeric"
        value={value === null ? '' : value.toLocaleString('id-ID')}
        placeholder={placeholder}
        onChange={(e) => onChange(nullable && e.target.value.trim() === '' ? null : parseRupiah(e.target.value))}
      />
      {hint && <span className="small muted" style={{ fontWeight: 400 }}>{hint}</span>}
    </label>
  );
}

export const DEFAULT_SETTINGS: PropertySettings = {
  checkInTime: '14:00',
  checkOutTime: '12:00',
  holdHours: 24,
  dueDay: 1,
  invoiceLeadDays: 7,
  lateFeePerDay: 50_000,
  lateFeeGraceDays: 0,
  lateFeeCap: null,
  defaultDeposit: 1_000_000,
  discountCap: 100_000,
  refundApprovalCap: null,
  electricityTariff: null,
  waterFlatFee: null,
  monthlyTarget: null,
  bankName: 'BCA',
  accountNo: '',
  accountName: 'PT Antasena Tropical',
};

const BANKS = ['BCA', 'Mandiri', 'BRI', 'BNI', 'BSI', 'CIMB Niaga', 'Permata'];

/** Aturan sewa, tagihan, dan rekening (FR-M2-05, P-01–P-09, T-10). */
export function SettingsFields({
  value: s,
  onChange,
  errors = {},
}: {
  value: PropertySettings;
  onChange: (next: PropertySettings) => void;
  errors?: Record<string, string>;
}) {
  const set = <K extends keyof PropertySettings>(k: K, v: PropertySettings[K]) => onChange({ ...s, [k]: v });
  const int = (v: string) => Number(v.replace(/\D/g, '')) || 0;
  const err = (k: string) => (errors[k] ? <span className="small" style={{ color: 'var(--red)' }} role="alert">{errors[k]}</span> : null);
  return (
    <>
      <h3 style={{ margin: 0 }}>Aturan sewa & tagihan</h3>
      <div className="grid g3">
        <label className="field">Jam check-in<input type="time" value={s.checkInTime} onChange={(e) => set('checkInTime', e.target.value)} /></label>
        <label className="field">Jam check-out<input type="time" value={s.checkOutTime} onChange={(e) => set('checkOutTime', e.target.value)} /></label>
        <label className="field">Masa hold booking (jam)<input type="number" min={1} max={168} value={s.holdHours} onChange={(e) => set('holdHours', int(e.target.value))} />{err('holdHours')}</label>
        <label className="field">Jatuh tempo setiap tanggal<input type="number" min={1} max={28} value={s.dueDay} onChange={(e) => set('dueDay', int(e.target.value))} />{err('dueDay')}</label>
        <label className="field">Invoice terbit (hari sebelum)<input type="number" min={1} max={14} value={s.invoiceLeadDays} onChange={(e) => set('invoiceLeadDays', int(e.target.value))} />{err('invoiceLeadDays')}</label>
        <MoneyInput label="Deposit standar" value={s.defaultDeposit} onChange={(v) => set('defaultDeposit', v ?? 0)} />
        <MoneyInput label="Denda keterlambatan / hari" value={s.lateFeePerDay} onChange={(v) => set('lateFeePerDay', v ?? 0)} />
        <label className="field">Masa tenggang denda (hari)<input type="number" min={0} max={31} value={s.lateFeeGraceDays} onChange={(e) => set('lateFeeGraceDays', int(e.target.value))} /><span className="small muted" style={{ fontWeight: 400 }}>Menunggu keputusan Q-01</span></label>
        <MoneyInput label="Batas maksimal denda" value={s.lateFeeCap} nullable placeholder="Tanpa batas" onChange={(v) => set('lateFeeCap', v)} />
        <MoneyInput label="Batas diskon tanpa approval Owner" value={s.discountCap} onChange={(v) => set('discountCap', v ?? 0)} />
        <MoneyInput label="Refund tanpa approval sampai" value={s.refundApprovalCap} nullable placeholder="Semua perlu approval" onChange={(v) => set('refundApprovalCap', v)} hint="Menunggu keputusan Q-03" />
        <MoneyInput label="Target pendapatan bulanan" value={s.monthlyTarget} nullable placeholder="Belum diatur" onChange={(v) => set('monthlyTarget', v)} />
        <MoneyInput label="Tarif listrik per kWh" value={s.electricityTariff} nullable placeholder="Belum diatur" onChange={(v) => set('electricityTariff', v)} hint="Menunggu keputusan Q-05" />
        <MoneyInput label="Air (flat per bulan)" value={s.waterFlatFee} nullable placeholder="Belum diatur" onChange={(v) => set('waterFlatFee', v)} />
      </div>
      <h3 style={{ margin: 0 }}>Rekening pembayaran</h3>
      <div className="grid g3">
        <label className="field">Bank *
          <select value={s.bankName ?? ''} onChange={(e) => set('bankName', e.target.value)}>
            {[...new Set([...BANKS, s.bankName ?? ''])].filter(Boolean).map((b) => <option key={b}>{b}</option>)}
          </select>
        </label>
        <label className="field">No. rekening *<input inputMode="numeric" value={s.accountNo ?? ''} onChange={(e) => set('accountNo', e.target.value.replace(/\D/g, ''))} />{err('accountNo')}</label>
        <label className="field">Atas nama *<input value={s.accountName ?? ''} onChange={(e) => set('accountName', e.target.value)} />{err('accountName')}</label>
      </div>
    </>
  );
}

export const PROPERTY_FACILITIES = ['WiFi', 'Parkir motor', 'Parkir mobil', 'Dapur bersama', 'Laundry', 'CCTV 24 jam', 'Akses kartu', 'Ruang tamu', 'Rooftop / jemuran', 'Musala'];
export const ROOM_FACILITIES = ['AC', 'Kamar mandi dalam', 'Water heater', 'Kasur + bantal', 'Lemari', 'Meja & kursi', 'Jendela luar', 'Smart TV', 'Kulkas mini', 'Balkon'];

/** Pilihan fasilitas berupa chip (bisa ditambah fasilitas di luar daftar). */
export function FacilityPicker({ options, value, onChange }: { options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const all = [...new Set([...options, ...value])];
  return (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      {all.map((x) => {
        const on = value.includes(x);
        return (
          <button
            key={x}
            type="button"
            className="chip"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((y) => y !== x) : [...value, x])}
            style={{ cursor: 'pointer', border: '1px solid var(--line-2)', background: on ? 'var(--wood)' : '#fff', color: on ? '#fff' : 'var(--ink)' }}
          >
            {on ? '✓ ' : ''}{x}
          </button>
        );
      })}
    </div>
  );
}
