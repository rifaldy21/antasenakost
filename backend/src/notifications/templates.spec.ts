import {
  MAX_ATTEMPTS,
  WA_TEMPLATES,
  maskPhone,
  nextAttemptAt,
  renderWa,
  waNumber,
} from './templates';

describe('template WhatsApp', () => {
  it('mengisi semua parameter', () => {
    const text = renderWa('invoice_issued', {
      name: 'John',
      number: 'INV-BGR-2701-101',
      period: 'Januari 2027',
      total: 'Rp 1.500.000',
      dueDate: '01-01-2027',
      link: 'https://app.antasena.id/portal/tagihan',
    });
    expect(text).toContain('INV-BGR-2701-101');
    expect(text).toContain('Rp 1.500.000');
    expect(text).not.toContain('undefined');
  });

  it('menolak parameter yang kurang', () => {
    expect(() => renderWa('otp', {})).toThrow('code');
  });

  it('setiap template punya contoh teks tanpa placeholder kosong', () => {
    for (const [name, t] of Object.entries(WA_TEMPLATES)) {
      const params = Object.fromEntries(t.params.map((p) => [p, `<${p}>`]));
      const text = t.text(params);
      for (const p of t.params) expect(text).toContain(`<${p}>`);
      expect(name).toMatch(/^[a-z0-9_]+$/);
    }
  });

  it('format nomor & penyamaran', () => {
    expect(waNumber('081234567890')).toBe('6281234567890');
    expect(maskPhone('081234567890')).toBe('0812•••••890');
  });
});

describe('retry outbox', () => {
  const now = new Date('2027-01-01T00:00:00Z');
  it('jeda bertambah lalu berhenti', () => {
    expect(nextAttemptAt(1, now)?.toISOString()).toBe(
      '2027-01-01T00:01:00.000Z',
    );
    expect(nextAttemptAt(4, now)?.toISOString()).toBe(
      '2027-01-01T01:00:00.000Z',
    );
    expect(nextAttemptAt(MAX_ATTEMPTS, now)).toBeNull();
  });
});
