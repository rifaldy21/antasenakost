// Format commit: <tipe>(<scope opsional>): <ringkasan>
// Contoh: feat(S3-04): validasi bentrok periode kontrak · fix(S4-05): denda tidak bertambah saat Pending
// Tipe: feat, fix, docs, refactor, test, chore, ci, build, perf, style, revert
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'subject-case': [0], // izinkan huruf besar/kecil bebas (bahasa Indonesia, singkatan)
    'scope-case': [0], // izinkan ID story seperti S3-04
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};
