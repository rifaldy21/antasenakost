/* eslint-disable */
// Membuat akun Super Admin PERTAMA di database produksi baru (seed menolak berjalan di production).
// Dijalankan sekali dari dalam image API, setelah `prisma migrate deploy`:
//
//   docker compose run --rm api node prisma/create-superadmin.js "Nama Admin" admin@domainanda.id
//
// Password diketik saat diminta (tidak tampil dan tidak tersimpan di riwayat shell).
// Tanpa terminal, password dibaca dari stdin dua baris (password, ulangi), mis. untuk otomasi.
// Akun pengelola berikutnya dibuat dari menu Pengguna & Akses oleh Super Admin ini.
const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');
const readline = require('node:readline');

const MIN = 12;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Tanpa terminal (password dikirim lewat pipe), baca baris demi baris dari stdin.
const lines = process.stdin.isTTY ? null : readline.createInterface({ input: process.stdin })[Symbol.asyncIterator]();

async function ask(question, hidden) {
  if (lines) {
    const { value } = await lines.next();
    return value ?? '';
  }
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Sembunyikan ketikan: tulis pertanyaan sekali, lalu bisukan keluaran.
      rl._writeToOutput = (s) => {
        if (s.includes(question)) process.stdout.write(question);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main() {
  const [name, rawEmail] = process.argv.slice(2);
  const email = (rawEmail || '').trim().toLowerCase();
  if (!name || !EMAIL_RE.test(email)) {
    console.error('Pemakaian: node prisma/create-superadmin.js "Nama Admin" email@domain');
    process.exit(2);
  }

  const prisma = new PrismaClient();
  try {
    const role = await prisma.role.findUnique({ where: { key: 'SUPERADMIN' } });
    if (!role) throw new Error('Peran Super Admin belum ada. Jalankan dulu: npx prisma migrate deploy');
    const existing = await prisma.user.count({ where: { role: 'SUPERADMIN', isActive: true } });
    if (existing > 0)
      throw new Error(
        'Sudah ada Super Admin aktif. Skrip ini hanya untuk akun pertama; lupa password → pakai "Lupa password?" di halaman masuk.',
      );
    if (await prisma.user.findUnique({ where: { email } })) throw new Error(`Email ${email} sudah dipakai.`);

    const password = await ask(`Password baru untuk ${email} (min. ${MIN} karakter, huruf + angka): `, true);
    if (password.length < MIN || !/[A-Za-z]/.test(password) || !/\d/.test(password))
      throw new Error(`Password minimal ${MIN} karakter dan harus berisi huruf serta angka.`);
    if ((await ask('Ulangi password: ', true)) !== password) throw new Error('Password tidak sama.');

    const user = await prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { name, email, role: 'SUPERADMIN', roleId: role.id, passwordHash: await argon2.hash(password) },
      });
      await tx.auditLog.create({
        data: {
          userId: u.id,
          actorLabel: `${name} (Super Admin)`,
          action: 'Buat Super Admin pertama',
          entity: 'User',
          entityId: u.id,
          summary: `${email} dibuat lewat skrip create-superadmin`,
        },
      });
      return u;
    });
    console.log(`Super Admin dibuat: ${user.name} <${user.email}>. Silakan masuk di halaman login.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error('Gagal:', e.message);
  process.exit(1);
});
