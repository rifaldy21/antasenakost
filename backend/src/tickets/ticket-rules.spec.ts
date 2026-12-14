import {
  autoCloseBefore,
  averageRating,
  isSlaBreached,
  slaDueAt,
  staffTargets,
} from './ticket-rules';

describe('ticket-rules', () => {
  const t0 = new Date('2026-12-14T01:00:00.000Z');

  it('SLA per urgensi: Darurat 4 jam, Tinggi 24, Sedang 48, Rendah 72 (FR-M12-02)', () => {
    expect(slaDueAt('EMERGENCY', t0).toISOString()).toBe(
      '2026-12-14T05:00:00.000Z',
    );
    expect(slaDueAt('HIGH', t0).toISOString()).toBe('2026-12-15T01:00:00.000Z');
    expect(slaDueAt('MEDIUM', t0).toISOString()).toBe(
      '2026-12-16T01:00:00.000Z',
    );
    expect(slaDueAt('LOW', t0).toISOString()).toBe('2026-12-17T01:00:00.000Z');
  });

  it('SLA terlewat hanya untuk tiket aktif yang batasnya sudah lewat', () => {
    const due = slaDueAt('EMERGENCY', t0);
    const later = new Date(due.getTime() + 1);
    expect(isSlaBreached({ status: 'NEW', slaDueAt: due }, later)).toBe(true);
    expect(
      isSlaBreached({ status: 'WAITING_PARTS', slaDueAt: due }, later),
    ).toBe(true);
    expect(isSlaBreached({ status: 'NEW', slaDueAt: due }, due)).toBe(false);
    expect(isSlaBreached({ status: 'RESOLVED', slaDueAt: due }, later)).toBe(
      false,
    );
    expect(isSlaBreached({ status: 'CLOSED', slaDueAt: due }, later)).toBe(
      false,
    );
  });

  it('staff tidak bisa memilih Baru atau Ditutup (BR-21)', () => {
    for (const from of [
      'NEW',
      'IN_PROGRESS',
      'WAITING_PARTS',
      'RESOLVED',
    ] as const) {
      expect(staffTargets(from)).not.toContain('NEW');
      expect(staffTargets(from)).not.toContain('CLOSED');
      expect(staffTargets(from)).not.toContain(from);
    }
    expect(staffTargets('CLOSED')).toEqual([]);
    expect(staffTargets('RESOLVED')).toEqual(['IN_PROGRESS']);
  });

  it('batas tutup otomatis N hari sebelum sekarang', () => {
    expect(autoCloseBefore(3, t0).toISOString()).toBe(
      '2026-12-11T01:00:00.000Z',
    );
  });

  it('rata-rata nilai 1 desimal, null bila kosong', () => {
    expect(averageRating([])).toBeNull();
    expect(averageRating([null, null])).toBeNull();
    expect(averageRating([5, 4, null, 4])).toBe(4.3);
  });
});
