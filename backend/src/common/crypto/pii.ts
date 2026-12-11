import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from 'node:crypto';

/**
 * Perlindungan data pribadi (NFR-04, UU PDP).
 * - encrypt/decrypt: AES-256-GCM untuk menyimpan NIK; format "v1.<iv>.<tag>.<ciphertext>" (base64url).
 * - blindIndex: HMAC-SHA256 untuk cek unik dan pencarian NIK tanpa mendekripsi.
 * Kunci rotasi: tambahkan prefix versi baru (v2) dan dekripsi sesuai prefix.
 */
export class PiiCipher {
  private readonly encKey: Buffer;
  private readonly hashKey: Buffer;

  constructor(encKeyB64: string, hashKeyB64: string) {
    this.encKey = Buffer.from(encKeyB64, 'base64');
    this.hashKey = Buffer.from(hashKeyB64, 'base64');
    if (this.encKey.length !== 32 || this.hashKey.length !== 32)
      throw new Error('Kunci PII harus 32 byte');
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encKey, iv);
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', iv, cipher.getAuthTag(), data]
      .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
      .join('.');
  }

  decrypt(token: string): string {
    const [version, iv, tag, data] = token.split('.');
    if (version !== 'v1' || !iv || !tag || !data)
      throw new Error('Format data terenkripsi tidak dikenal');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encKey,
      Buffer.from(iv, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(data, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }

  /** Normalisasi (hanya digit) lalu HMAC, supaya "3271 0000..." dan "32710000..." sama. */
  blindIndex(value: string): string {
    return createHmac('sha256', this.hashKey)
      .update(value.replace(/\D/g, ''))
      .digest('hex');
  }
}

/** Tampilan tersamar: 3271********0012 */
export const maskNik = (nik: string) =>
  nik.length <= 8
    ? '*'.repeat(nik.length)
    : nik.slice(0, 4) + '*'.repeat(nik.length - 8) + nik.slice(-4);
