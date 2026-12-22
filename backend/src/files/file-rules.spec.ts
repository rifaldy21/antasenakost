import { checkUpload, contentMatches, objectKey } from './file-rules';

describe('file-rules', () => {
  it('menerima foto KTP JPEG di bawah 10 MB', () => {
    expect(checkUpload('ktp', 'image/jpeg', 2_000_000)).toBeNull();
  });

  it('menolak PDF untuk foto KTP', () => {
    expect(checkUpload('ktp', 'application/pdf', 1000)).toMatch(
      /tidak diizinkan/,
    );
  });

  it('menolak file di atas batas ukuran', () => {
    expect(
      checkUpload('payment_proof', 'application/pdf', 11 * 1024 * 1024),
    ).toMatch(/maksimal 10 MB/);
  });

  it('mengizinkan video untuk lampiran tiket sampai 50 MB', () => {
    expect(
      checkUpload('ticket_attachment', 'video/mp4', 40 * 1024 * 1024),
    ).toBeNull();
  });

  it('membuat kunci objek tanpa nama asli file', () => {
    const key = objectKey(
      'payment_proof',
      'abc',
      'image/png',
      new Date('2026-12-11T00:00:00Z'),
    );
    expect(key).toBe('payment_proof/2026/12/abc.png');
  });
});

describe('contentMatches (magic bytes)', () => {
  const bytes = (...xs: (number | string)[]) =>
    Buffer.concat(
      xs.map((x) =>
        typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from([x]),
      ),
    );
  const box = (type: string, brand: string) =>
    bytes(0, 0, 0, 0x18, type, brand, 0, 0, 0, 0);

  it('menerima JPEG, PNG, WEBP, PDF asli', () => {
    expect(contentMatches('image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(
      true,
    );
    expect(
      contentMatches('image/png', bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a)),
    ).toBe(true);
    expect(
      contentMatches('image/webp', bytes('RIFF', 1, 2, 3, 4, 'WEBPVP8 ')),
    ).toBe(true);
    expect(contentMatches('application/pdf', bytes('%PDF-1.7\n'))).toBe(true);
  });

  it('menerima HEIC dan video MP4/MOV', () => {
    expect(contentMatches('image/heic', box('ftyp', 'heic'))).toBe(true);
    expect(contentMatches('video/mp4', box('ftyp', 'isom'))).toBe(true);
    expect(contentMatches('video/quicktime', box('ftyp', 'qt  '))).toBe(true);
    expect(contentMatches('video/quicktime', box('moov', 'xxxx'))).toBe(true);
  });

  it('menolak file yang hanya diganti nama/tipe', () => {
    const exe = bytes('MZ', 0x90, 0, 3, 0, 0, 0);
    const html = bytes('<!DOCTYPE html><script>alert(1)</script>');
    expect(contentMatches('image/jpeg', exe)).toBe(false);
    expect(contentMatches('image/png', html)).toBe(false);
    expect(contentMatches('application/pdf', html)).toBe(false);
    expect(contentMatches('video/mp4', exe)).toBe(false);
    expect(contentMatches('image/heic', box('ftyp', 'isom'))).toBe(false);
    expect(contentMatches('video/mp4', box('ftyp', 'heic'))).toBe(false);
    expect(contentMatches('image/jpeg', bytes())).toBe(false);
    expect(contentMatches('text/html', html)).toBe(false);
  });
});
