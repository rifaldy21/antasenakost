import { randomBytes } from 'node:crypto';
import { maskNik, PiiCipher } from './pii';

const key = () => randomBytes(32).toString('base64');

describe('PiiCipher', () => {
  const cipher = new PiiCipher(key(), key());

  it('mengenkripsi lalu mendekripsi kembali NIK', () => {
    const token = cipher.encrypt('3271000000000012');
    expect(token.startsWith('v1.')).toBe(true);
    expect(token).not.toContain('3271000000000012');
    expect(cipher.decrypt(token)).toBe('3271000000000012');
  });

  it('menghasilkan ciphertext berbeda untuk input yang sama (IV acak)', () => {
    expect(cipher.encrypt('3271000000000012')).not.toBe(
      cipher.encrypt('3271000000000012'),
    );
  });

  it('menolak ciphertext yang diubah', () => {
    const parts = cipher.encrypt('3271000000000012').split('.');
    parts[3] = Buffer.from('ubah').toString('base64url');
    expect(() => cipher.decrypt(parts.join('.'))).toThrow();
  });

  it('blind index stabil dan mengabaikan pemisah', () => {
    expect(cipher.blindIndex('3271 0000 0000 0012')).toBe(
      cipher.blindIndex('3271000000000012'),
    );
    expect(cipher.blindIndex('3271000000000012')).not.toBe(
      cipher.blindIndex('3271000000000013'),
    );
  });

  it('menolak kunci yang bukan 32 byte', () => {
    expect(
      () => new PiiCipher(randomBytes(16).toString('base64'), key()),
    ).toThrow();
  });
});

describe('maskNik', () => {
  it('menyamarkan bagian tengah', () =>
    expect(maskNik('3271000000000012')).toBe('3271********0012'));
});
