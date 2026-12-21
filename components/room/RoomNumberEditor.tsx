'use client';

/** BR-23 (dilonggarkan): 1–5 karakter huruf/angka (118, 118A, A1). Sama dengan ROOM_NUMBER_RE di backend. */
export const ROOM_NUMBER_RE = /^[A-Z0-9]{1,5}$/;

/** Nomor kamar dinormalkan seperti di backend: tanpa spasi, huruf kapital. */
export const normalizeRoomNo = (v: string) => v.replace(/\s+/g, '').toUpperCase().slice(0, 5);

/**
 * Masalah per nomor: format salah, dipakai dua kali di daftar ini, atau sudah ada di properti (`taken`).
 * @returns peta indeks → pesan singkat.
 */
export function roomNumberProblems(numbers: string[], taken?: Set<string>) {
  const count = new Map<string, number>();
  numbers.forEach((n) => count.set(n, (count.get(n) ?? 0) + 1));
  const out = new Map<number, string>();
  numbers.forEach((n, i) => {
    if (!ROOM_NUMBER_RE.test(n)) out.set(i, n ? 'format salah' : 'kosong');
    else if ((count.get(n) ?? 0) > 1) out.set(i, 'ganda');
    else if (taken?.has(n)) out.set(i, 'sudah ada');
  });
  return out;
}

/** Daftar nomor kamar yang bisa diedit satu per satu. */
export default function RoomNumberEditor({ numbers, onChange, problems, label }: {
  numbers: string[];
  onChange: (next: string[]) => void;
  /** Hasil roomNumberProblems (bisa dihitung lintas lantai oleh pemanggil). */
  problems: Map<number, string>;
  label: string;
}) {
  if (!numbers.length) return <span className="small muted">Belum ada kamar di lantai ini.</span>;
  return (
    <ul className="roomno-list" aria-label={label}>
      {numbers.map((n, i) => {
        const p = problems.get(i);
        return (
          <li key={i}>
            <input
              className={'roomno' + (p ? ' bad' : '')}
              value={n}
              maxLength={5}
              aria-label={`${label}, kamar ke-${i + 1}`}
              aria-invalid={!!p}
              title={p ? `${n || '(kosong)'}: ${p}` : undefined}
              onChange={(e) => onChange(numbers.map((x, k) => (k === i ? normalizeRoomNo(e.target.value) : x)))}
            />
          </li>
        );
      })}
    </ul>
  );
}
