export const metadata = { title: 'Offline' };
export default function Offline() {
  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center', background: 'var(--walnut)', color: '#f3eadb' }}>
      <img src="/emblem.png" alt="" width={88} height={88} style={{ borderRadius: '50%' }} />
      <h1 style={{ color: '#efe3cf' }}>Anda sedang offline</h1>
      <p style={{ maxWidth: 360, color: '#e4d5be' }}>Halaman yang pernah dibuka tetap bisa dilihat. Transaksi akan bisa disimpan lagi setelah koneksi kembali.</p>
      <a href="/dashboard" className="btn" style={{ background: 'var(--champ)', borderColor: 'var(--champ)', color: 'var(--walnut)' }}>Coba lagi</a>
    </main>
  );
}
