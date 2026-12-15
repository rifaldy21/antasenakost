'use client';
import { useEffect } from 'react';

/**
 * Tampilan HP: setiap tabel data diberi label kolom (`data-label` dari judul kolom di thead)
 * sehingga CSS bisa menampilkannya sebagai kartu bertumpuk di layar sempit (lihat `table[data-cards]`).
 * Tabel yang harus tetap berupa tabel diberi class `keep-table`.
 */
function label(root: ParentNode) {
  root.querySelectorAll<HTMLTableElement>('table:not(.keep-table)').forEach((t) => {
    const heads = Array.from(t.tHead?.rows[0]?.cells ?? []);
    if (!heads.length) return;
    const names: string[] = [];
    heads.forEach((th) => {
      // Judul yang hanya untuk pembaca layar (mis. "Aksi") tidak perlu jadi label di kartu.
      const visible = th.querySelector('.sr-only') && th.textContent?.trim() === th.querySelector('.sr-only')?.textContent?.trim() ? '' : th.textContent?.trim() ?? '';
      for (let k = 0; k < (th.colSpan || 1); k++) names.push(visible);
    });
    Array.from(t.tBodies).concat(t.tFoot ? [t.tFoot] : []).forEach((sec) => {
      // Kolom yang masih ditempati sel rowSpan dari baris sebelumnya: kolom → sisa baris.
      const held = new Map<number, number>();
      Array.from(sec.rows).forEach((tr) => {
        let col = 0;
        const skip = () => { while ((held.get(col) ?? 0) > 0) col++; };
        Array.from(tr.cells).forEach((td) => {
          skip();
          const span = td.colSpan || 1;
          const name = span > 1 && tr.cells.length === 1 ? '' : names[col] ?? '';
          if (td.dataset.label !== name) td.dataset.label = name;
          if (td.rowSpan > 1) for (let k = 0; k < span; k++) held.set(col + k, td.rowSpan);
          col += span;
        });
        held.forEach((n, c) => (n <= 1 ? held.delete(c) : held.set(c, n - 1)));
      });
    });
    if (!t.hasAttribute('data-cards')) t.setAttribute('data-cards', '');
  });
}

export default function ResponsiveTables() {
  useEffect(() => {
    let frame = 0;
    const run = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => label(document)); };
    run();
    const obs = new MutationObserver(run);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => { obs.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  return null;
}
