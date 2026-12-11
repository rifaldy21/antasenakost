import { checkUpload, objectKey } from './file-rules';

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
