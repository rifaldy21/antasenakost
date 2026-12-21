'use client';
import { useState } from 'react';
import { properties, propName } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { ACCOUNTS, PERM_CATALOG, PERM_LABEL, STAFF_PERM_LABELS, type Perm } from '@/lib/roles';
import {
  MAX_LEVELS, addUser, createRole, deleteBlock, deleteRole, emailTaken, outsideScope, policyProblems, roleName, roleProblem, setPolicy,
  setUserActive, setUserRole, updateRole, useAccessStore, usersOfRole, type ApprovalPolicy, type RoleRow, type RoleScope,
} from '@/lib/access-store';
import { PageHead } from '@/components/ui';
import Modal from '@/components/Modal';

type Tab = 'users' | 'roles' | 'approval' | 'tenants';
const TABS: { id: Tab; label: string }[] = [
  { id: 'users', label: 'Pengguna' },
  { id: 'roles', label: 'Peran & hak akses' },
  { id: 'approval', label: 'Persetujuan pembayaran' },
  { id: 'tenants', label: 'Akun penghuni' },
];
const box = { width: 18, height: 18, accentColor: 'var(--wood)' } as const;
const Ok = ({ text }: { text: string }) => (text ? <div className="alert ok small" role="status">{text}</div> : null);
const Err = ({ text }: { text?: string | null }) => (text ? <div className="alert red small" role="alert">{text}</div> : null);
const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;

// ─── Pengguna ────────────────────────────────────────────────────────────────

function PasswordFields({ value, onChange }: { value: { a: string; b: string }; onChange: (v: { a: string; b: string }) => void }) {
  return (
    <div className="grid g2">
      <label className="field">Password *<input type="password" autoComplete="new-password" value={value.a} onChange={(e) => onChange({ ...value, a: e.target.value })} placeholder="Minimal 8 karakter" /></label>
      <label className="field">Ulangi password *<input type="password" autoComplete="new-password" value={value.b} onChange={(e) => onChange({ ...value, b: e.target.value })} /></label>
    </div>
  );
}
const passwordProblem = (p: { a: string; b: string }) =>
  p.a.length < 8 ? 'Password minimal 8 karakter.' : !/[A-Za-z]/.test(p.a) || !/\d/.test(p.a) ? 'Password harus berisi huruf dan angka.' : p.a !== p.b ? 'Kedua password tidak sama.' : null;

function AddUser({ onClose, onDone }: { onClose: () => void; onDone: (m: string) => void }) {
  const { roles } = useAccessStore();
  const [f, setF] = useState({ name: '', email: '', roleId: 'staff' });
  const [pw, setPw] = useState({ a: '', b: '' });
  const [err, setErr] = useState<string | null>(null);
  const role = roles.find((r) => r.id === f.roleId);
  const save = () => {
    const e = f.name.trim().length < 2 ? 'Nama minimal 2 karakter.'
      : !/^\S+@\S+\.\S+$/.test(f.email) ? 'Format email tidak valid.'
      : emailTaken(f.email) ? 'Email sudah dipakai pengguna lain.'
      : passwordProblem(pw);
    setErr(e);
    if (e) return;
    addUser({ name: f.name.trim(), email: f.email.trim().toLowerCase(), roleId: f.roleId });
    onDone(`${f.name.trim()} ditambahkan sebagai ${role?.name}. Pengguna bisa langsung login dengan email & password tersebut.`);
  };
  return (
    <Modal open onClose={onClose} title="Tambah pengguna"
      footer={<><button type="button" className="btn" onClick={onClose}>Batal</button><button type="button" className="btn primary" onClick={save}>Simpan pengguna</button></>}>
      <div className="stack">
        <div className="grid g2">
          <label className="field">Nama *<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="field">Email *<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="nama@antasena.id" /></label>
        </div>
        <label className="field">Peran *
          <select value={f.roleId} onChange={(e) => setF({ ...f, roleId: e.target.value })}>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}{r.system ? '' : ' (kustom)'} · {r.scope === 'GLOBAL' ? 'semua properti' : 'per properti'}</option>)}
          </select>
        </label>
        {role?.scope === 'PROPERTY' && <p className="small muted" style={{ margin: 0 }}>Peran per properti: setelah disimpan, centang properti dan izinnya di tabel penugasan.</p>}
        <PasswordFields value={pw} onChange={setPw} />
        <p className="small muted" style={{ margin: 0 }}>Tanpa undangan email atau OTP: password diisi langsung. Pengguna bisa menggantinya lewat &ldquo;Lupa password&rdquo; di halaman login.</p>
        <Err text={err} />
      </div>
    </Modal>
  );
}

function ResetPassword({ who, onClose, onDone }: { who: { name: string; email: string }; onClose: () => void; onDone: (m: string) => void }) {
  const [pw, setPw] = useState({ a: '', b: '' });
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title={`Ubah password · ${who.name}`}
      footer={
        <>
          <button type="button" className="btn" style={{ marginRight: 'auto' }} onClick={() => onDone(`Password baru dibuat otomatis dan dikirim ke ${who.email}.`)}>Kirim password baru ke email</button>
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button type="button" className="btn primary" onClick={() => { const e = passwordProblem(pw); setErr(e); if (!e) onDone(`Password ${who.name} diganti. Sesi login lamanya diakhiri.`); }}>Simpan password</button>
        </>
      }>
      <div className="stack">
        <p className="small muted" style={{ margin: 0 }}>Isi password baru secara manual, atau kirim password acak ke <b>{who.email}</b>. Perubahan tercatat di audit log.</p>
        <PasswordFields value={pw} onChange={setPw} />
        <Err text={err} />
      </div>
    </Modal>
  );
}

type Matrix = Record<string, Record<string, Perm[]>>;
const initialMatrix: Matrix = Object.fromEntries(ACCOUNTS.filter((a) => a.role === 'staff').map((a) => [a.uid, Object.fromEntries((a.assign ?? []).map((x) => [x.propertyId, [...x.perms]]))]));

function UsersTab() {
  const { users, roles } = useAccessStore();
  const [adding, setAdding] = useState(false);
  const [resetFor, setResetFor] = useState<{ name: string; email: string } | null>(null);
  const [msg, setMsg] = useState('');
  const [matrix, setMatrix] = useState<Matrix>(initialMatrix);
  const [assignMsg, setAssignMsg] = useState('');
  const scopeOf = (roleId: string) => roles.find((r) => r.id === roleId);
  const propertyUsers = users.filter((u) => scopeOf(u.roleId)?.scope === 'PROPERTY');
  const toggleAssign = (uid: string, pid: string, ceiling: Perm[]) => { setAssignMsg(''); setMatrix((m) => { const u = { ...(m[uid] ?? {}) }; if (u[pid]) delete u[pid]; else u[pid] = ceiling.filter((p) => ['room.status', 'checkin', 'ticket.handle'].includes(p)); return { ...m, [uid]: u }; }); };
  const togglePerm = (uid: string, pid: string, perm: Perm) => { setAssignMsg(''); setMatrix((m) => { const cur = m[uid]?.[pid] ?? []; return { ...m, [uid]: { ...m[uid], [pid]: cur.includes(perm) ? cur.filter((x) => x !== perm) : [...cur, perm] } }; }); };
  const changeRole = (uid: string, name: string, roleId: string) => {
    if (!window.confirm(`Ubah peran ${name} menjadi ${roleName(roleId)}? Sesi login ${name} akan diakhiri.`)) return;
    setUserRole(uid, roleId);
    const r = scopeOf(roleId);
    setMatrix((m) => {
      if (r?.scope !== 'PROPERTY') { const n = { ...m }; delete n[uid]; return n; }
      return { ...m, [uid]: Object.fromEntries(Object.entries(m[uid] ?? {}).map(([pid, ps]) => [pid, ps.filter((p) => r.perms.includes(p))])) };
    });
    setMsg(`Peran ${name} diubah menjadi ${roleName(roleId)}. Tercatat di audit log.`);
  };

  return (
    <>
      <section className="card stack">
        <div className="row between">
          <div><h2>Pengguna</h2><p className="small muted" style={{ margin: 0 }}>Pengelola yang bisa login. Peran menentukan menu dan izin.</p></div>
          <button className="btn primary" onClick={() => setAdding(true)}>+ Tambah pengguna</button>
        </div>
        <Ok text={msg} />
        <div className="table-wrap"><table>
          <thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Properti</th><th>Status</th><th aria-label="Aksi" /></tr></thead>
          <tbody>
            {users.map((u) => {
              const r = scopeOf(u.roleId);
              const locked = u.uid === 'admin';
              return (
                <tr key={u.uid}>
                  <td style={{ fontWeight: 600 }}>{u.name}</td>
                  <td className="small">{u.email}</td>
                  <td>
                    <select aria-label={`Peran ${u.name}`} value={u.roleId} disabled={locked} title={locked ? 'Tidak bisa mengubah peran akun sendiri' : undefined} onChange={(e) => changeRole(u.uid, u.name, e.target.value)}>
                      {roles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </td>
                  <td className="small">{r?.scope === 'PROPERTY' ? Object.keys(matrix[u.uid] ?? {}).map(propName).join(', ') || '—' : 'Semua'}</td>
                  <td>{u.active ? 'Aktif' : <span className="muted">Nonaktif</span>}</td>
                  <td className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <button className="btn sm" onClick={() => setResetFor({ name: u.name, email: u.email })}>Password</button>
                    {!locked && <button className="btn sm" onClick={() => { setUserActive(u.uid, !u.active); setMsg(`${u.name} ${u.active ? 'dinonaktifkan; sesi login diakhiri' : 'diaktifkan kembali'}.`); }}>{u.active ? 'Nonaktifkan' : 'Aktifkan'}</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </section>

      <section className="card stack">
        <div className="row between">
          <div>
            <h2>Penugasan per properti</h2>
            <p className="small muted" style={{ margin: 0 }}>Untuk pengguna berperan per properti. Izin tidak bisa melebihi izin perannya (kotak abu-abu = di luar peran).</p>
          </div>
          <button className="btn primary" onClick={() => setAssignMsg('Penugasan disimpan dan tercatat di audit log. Berlaku saat pengguna login berikutnya.')}>Simpan penugasan</button>
        </div>
        <Ok text={assignMsg} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Pengguna</th><th>Properti</th><th>Ditugaskan</th>{STAFF_PERM_LABELS.map((x) => <th key={x.perm} className="small" style={{ whiteSpace: 'normal', minWidth: 76 }}>{x.label}</th>)}</tr></thead>
            <tbody>
              {propertyUsers.flatMap((u) => {
                const ceiling = scopeOf(u.roleId)?.perms ?? [];
                return properties.map((p, i) => {
                  const perms = matrix[u.uid]?.[p.id];
                  return (
                    <tr key={u.uid + p.id} style={i === 0 ? { borderTop: '2px solid var(--line-2)' } : undefined}>
                      <td style={{ fontWeight: 600 }}>{i === 0 ? <>{u.name}<div className="small muted" style={{ fontWeight: 400 }}>{roleName(u.roleId)}</div></> : ''}</td>
                      <td>{propName(p.id)}</td>
                      <td><input type="checkbox" aria-label={`${u.name} ditugaskan di ${p.name}`} checked={!!perms} onChange={() => toggleAssign(u.uid, p.id, ceiling)} style={box} /></td>
                      {STAFF_PERM_LABELS.map((x) => {
                        const out = !ceiling.includes(x.perm);
                        return (
                          <td key={x.perm}><input type="checkbox" aria-label={`${u.name} · ${p.name} · ${x.label}`} title={out ? `Di luar izin peran ${roleName(u.roleId)}` : undefined}
                            disabled={!perms || out} checked={!!perms?.includes(x.perm)} onChange={() => togglePerm(u.uid, p.id, x.perm)} style={box} /></td>
                        );
                      })}
                    </tr>
                  );
                });
              })}
              {!propertyUsers.length && <tr><td colSpan={3 + STAFF_PERM_LABELS.length} className="muted">Belum ada pengguna berperan per properti.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {adding && <AddUser onClose={() => setAdding(false)} onDone={(m) => { setAdding(false); setMsg(m); }} />}
      {resetFor && <ResetPassword who={resetFor} onClose={() => setResetFor(null)} onDone={(m) => { setResetFor(null); setMsg(m); }} />}
    </>
  );
}

// ─── Peran & hak akses ────────────────────────────────────────────────────────

function RoleModal({ role, onClose, onDone }: { role?: RoleRow; onClose: () => void; onDone: (m: string) => void }) {
  const [f, setF] = useState({ name: role?.name ?? '', description: role?.description ?? '', scope: role?.scope ?? ('GLOBAL' as RoleScope), perms: role?.perms ?? ([] as Perm[]) });
  const [err, setErr] = useState<string | null>(null);
  const sa = role?.system === 'superadmin';
  const system = !!role?.system;
  const users = role ? usersOfRole(role.id) : 0;
  const removed = role ? role.perms.filter((p) => !f.perms.includes(p)) : [];
  const toggle = (p: Perm) => setF((x) => ({ ...x, perms: x.perms.includes(p) ? x.perms.filter((y) => y !== p) : [...x.perms, p] }));
  const setScope = (scope: RoleScope) => setF((x) => ({ ...x, scope, perms: x.perms.filter((p) => !outsideScope(scope, [p]).length) }));
  const save = () => {
    const e = roleProblem(f, role?.id);
    setErr(e);
    if (e) return;
    if (role) { updateRole(role.id, f); onDone(`Peran ${f.name.trim()} diperbarui${removed.length && f.scope === 'PROPERTY' ? '; izin penugasan yang melebihi peran ikut dicabut' : ''}. Berlaku saat pengguna login berikutnya.`); }
    else { createRole(f); onDone(`Peran ${f.name.trim()} ditambahkan. Pilih peran ini saat menambah atau mengubah pengguna.`); }
  };
  return (
    <Modal wide open onClose={onClose} title={role ? `Ubah peran · ${role.name}` : 'Tambah peran'}
      footer={<><button type="button" className="btn" onClick={onClose}>Batal</button>{!sa && <button type="button" className="btn primary" onClick={save}>{role ? 'Simpan perubahan' : 'Tambah peran'}</button>}</>}>
      <div className="stack">
        {sa && <div className="alert small">Super Admin selalu memiliki semua izin dan tidak bisa diubah, agar selalu ada yang bisa mengelola sistem.</div>}
        <div className="grid g2">
          <label className="field">Nama peran *<input value={f.name} disabled={system} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Mis. Finance, Kasir, Manajer Area" />{system && <span className="small muted" style={{ fontWeight: 400 }}>Nama peran bawaan tidak bisa diubah.</span>}</label>
          <label className="field">Keterangan<input value={f.description} disabled={sa} maxLength={160} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <span className="small" style={{ fontWeight: 600 }}>Cakupan</span>
          <div className="scope-opts" role="radiogroup" aria-label="Cakupan peran">
            {([['GLOBAL', 'Semua properti', 'Seperti Owner: izin berlaku di semua properti.'], ['PROPERTY', 'Per properti', 'Seperti Staff: properti & izin diatur di tabel penugasan.']] as const).map(([v, t, d]) => (
              <label key={v} className={'scope-opt' + (f.scope === v ? ' on' : '') + (system || (role && users) ? ' locked' : '')}>
                <input type="radio" name="scope" checked={f.scope === v} disabled={system || (!!role && users > 0)} onChange={() => setScope(v)} />
                <span><b>{t}</b><span className="small muted" style={{ display: 'block' }}>{d}</span></span>
              </label>
            ))}
          </div>
          {role && !system && users > 0 && <span className="small muted">Cakupan tidak bisa diubah karena peran dipakai {users} pengguna.</span>}
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <span className="small" style={{ fontWeight: 600 }}>Izin · {f.perms.length} dipilih</span>
          <div className="perm-grid">
            {PERM_CATALOG.map((x) => {
              const off = f.scope === 'PROPERTY' && !x.property;
              return (
                <label key={x.perm} className="row small" style={{ gap: 8, flexWrap: 'nowrap', opacity: off ? 0.45 : 1 }} title={off ? 'Hanya untuk peran semua properti' : undefined}>
                  <input type="checkbox" style={box} checked={f.perms.includes(x.perm)} disabled={sa || off} onChange={() => toggle(x.perm)} />{x.label}
                </label>
              );
            })}
          </div>
        </div>
        {role && removed.length > 0 && users > 0 && (
          <div className="alert small">Izin dicabut dari {users} pengguna: {removed.map((p) => PERM_LABEL[p]).join(', ')}.</div>
        )}
        <Err text={err} />
      </div>
    </Modal>
  );
}

function RolesTab() {
  const { roles } = useAccessStore();
  const [editing, setEditing] = useState<RoleRow | 'new' | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const remove = (r: RoleRow) => {
    const block = deleteBlock(r);
    if (block) { setMsg(''); setErr(`${r.name}: ${block}`); return; }
    if (!window.confirm(`Hapus peran ${r.name}?`)) return;
    deleteRole(r.id);
    setErr('');
    setMsg(`Peran ${r.name} dihapus. Tercatat di audit log.`);
  };
  return (
    <section className="card stack">
      <div className="row between">
        <div><h2>Peran & hak akses</h2><p className="small muted" style={{ margin: 0 }}>Peran bawaan tidak bisa dihapus. Tambahkan peran sendiri, mis. Finance atau Kasir, lalu pilih izinnya.</p></div>
        <button className="btn primary" onClick={() => setEditing('new')}>+ Tambah peran</button>
      </div>
      <Ok text={msg} /><Err text={err} />
      <div className="table-wrap"><table>
        <thead><tr><th>Peran</th><th>Cakupan</th><th>Izin</th><th>Pengguna</th><th aria-label="Aksi" /></tr></thead>
        <tbody>
          {roles.map((r) => (
            <tr key={r.id}>
              <td><b>{r.name}</b> {r.system ? <span className="chip" style={{ background: 'var(--sand)', color: 'var(--wood-dark)' }}>bawaan</span> : <span className="chip" style={{ background: 'var(--gold-soft)', color: 'var(--gold-ink)' }}>kustom</span>}<div className="small muted">{r.description}</div></td>
              <td>{r.scope === 'GLOBAL' ? 'Semua properti' : 'Per properti'}</td>
              <td className="small" style={{ minWidth: 220, whiteSpace: 'normal' }}>{r.system === 'superadmin' ? 'Semua izin' : r.perms.map((p) => PERM_LABEL[p]).join(', ')}</td>
              <td>{usersOfRole(r.id)}</td>
              <td className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <button className="btn sm" onClick={() => { setErr(''); setEditing(r); }}>{r.system === 'superadmin' ? 'Lihat' : 'Ubah'}</button>
                {!r.system && <button className="btn sm danger" onClick={() => remove(r)}>Hapus</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="small muted" style={{ margin: 0 }}>Mockup: login demo memakai peran bawaan dan contoh peran kustom &ldquo;Finance&rdquo; (akun Fina). Di sistem nyata, perubahan izin berlaku saat pengguna login berikutnya.</p>
      {editing && <RoleModal role={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onDone={(m) => { setEditing(null); setErr(''); setMsg(m); }} />}
    </section>
  );
}

// ─── Persetujuan pembayaran ───────────────────────────────────────────────────

function ApprovalTab() {
  const { policy, roles } = useAccessStore();
  const [draft, setDraft] = useState<ApprovalPolicy>(policy);
  const [msg, setMsg] = useState('');
  const [tried, setTried] = useState(false);
  const problems = policyProblems(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(policy);
  const edit = (fn: (p: ApprovalPolicy) => ApprovalPolicy) => { setMsg(''); setDraft(fn); };
  const setLevel = (i: number, patch: Partial<ApprovalPolicy['levels'][number]>) => edit((p) => ({ ...p, levels: p.levels.map((l, k) => (k === i ? { ...l, ...patch } : l)) }));
  const move = (i: number, d: -1 | 1) => edit((p) => { const l = [...p.levels]; [l[i], l[i + d]] = [l[i + d], l[i]]; return { ...p, levels: l }; });
  const names = (ids: string[]) => ids.map(roleName).join(' / ');
  const save = () => {
    setTried(true);
    if (problems.length) return;
    setPolicy(draft);
    setMsg('Alur persetujuan disimpan. Berlaku untuk pembayaran yang dicatat atau diunggah setelah ini; pembayaran yang sedang menunggu tetap memakai alur saat dibuat.');
  };

  return (
    <section className="card stack">
      <div>
        <h2>Persetujuan pembayaran bertingkat</h2>
        <p className="small muted" style={{ margin: 0 }}>Setiap bukti bayar atau pembayaran tunai harus disetujui berurutan oleh tiap tingkat. Invoice baru Lunas setelah tingkat terakhir menyetujui. Ditolak di tingkat mana pun, invoice kembali belum dibayar.</p>
      </div>
      <ol className="level-list">
        {draft.levels.map((l, i) => (
          <li key={i} className="level-item">
            <div className="row between">
              <b>Tingkat {i + 1}</b>
              <span className="row" style={{ gap: 6 }}>
                <button type="button" className="btn sm" aria-label={`Naikkan tingkat ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className="btn sm" aria-label={`Turunkan tingkat ${i + 1}`} disabled={i === draft.levels.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button type="button" className="btn sm danger" disabled={draft.levels.length === 1} onClick={() => edit((p) => ({ ...p, levels: p.levels.filter((_, k) => k !== i) }))}>Hapus</button>
              </span>
            </div>
            <div className="grid g2">
              <label className="field">Nama tingkat<input value={l.name} maxLength={40} onChange={(e) => setLevel(i, { name: e.target.value })} /></label>
              <label className="field">Berlaku bila nominal ≥
                <input inputMode="numeric" value={l.minAmount ? l.minAmount.toLocaleString('id-ID') : '0'} disabled={i === 0} onChange={(e) => setLevel(i, { minAmount: num(e.target.value) })} />
                <span className="small muted" style={{ fontWeight: 400 }}>{i === 0 ? 'Tingkat 1 berlaku untuk semua nominal.' : l.minAmount ? `Pembayaran di bawah ${rupiah(l.minAmount)} melewati tingkat ini.` : 'Berlaku untuk semua nominal.'}</span>
              </label>
            </div>
            <div className="stack" style={{ gap: 6 }}>
              <span className="small" style={{ fontWeight: 600 }}>Peran yang boleh menyetujui</span>
              <div className="row" style={{ gap: 14 }}>
                {roles.map((r) => (
                  <label key={r.id} className="row small" style={{ gap: 6 }}>
                    <input type="checkbox" style={box} checked={l.roleIds.includes(r.id)} onChange={() => setLevel(i, { roleIds: l.roleIds.includes(r.id) ? l.roleIds.filter((x) => x !== r.id) : [...l.roleIds, r.id] })} />{r.name}
                  </label>
                ))}
              </div>
              <span className="small muted">Peran per properti (mis. Staff) hanya bisa menyetujui di properti tempat ia ditugaskan dengan izin &ldquo;Catat & verifikasi pembayaran&rdquo;.</span>
            </div>
          </li>
        ))}
      </ol>
      <div className="row">
        <button type="button" className="btn" disabled={draft.levels.length >= MAX_LEVELS}
          onClick={() => edit((p) => ({ ...p, levels: [...p.levels, { name: `Tingkat ${p.levels.length + 1}`, roleIds: [], minAmount: p.levels.at(-1)?.minAmount ?? 0 }] }))}>
          + Tambah tingkat
        </button>
        <span className="small muted">Maksimal {MAX_LEVELS} tingkat.</span>
      </div>
      <label className="row small" style={{ gap: 8 }}>
        <input type="checkbox" style={box} checked={draft.distinct} onChange={(e) => edit((p) => ({ ...p, distinct: e.target.checked }))} />
        Satu orang hanya boleh menyetujui satu tingkat pada pembayaran yang sama
      </label>
      <div className="alert small"><div><b>Alur:</b> {draft.levels.map((l, i) => `${i + 1}. ${l.name || '—'} (${names(l.roleIds) || 'belum ada peran'}${l.minAmount ? `, ≥ ${rupiah(l.minAmount)}` : ''})`).join(' → ')} → <b>Paid</b> + kuitansi.</div></div>
      {tried && problems.length > 0 && <div className="alert red small" role="alert"><ul style={{ margin: 0, paddingLeft: 18 }}>{problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}
      <Ok text={msg} />
      <div className="row">
        <button className="btn primary" disabled={!dirty} onClick={save}>Simpan alur</button>
        <button className="btn" disabled={!dirty} onClick={() => { setDraft(policy); setTried(false); }}>Batalkan</button>
      </div>
    </section>
  );
}

// ─── Akun penghuni ────────────────────────────────────────────────────────────

function TenantsTab() {
  const { tenantAccounts } = useAccessStore();
  const [resetFor, setResetFor] = useState<{ name: string; email: string } | null>(null);
  const [msg, setMsg] = useState('');
  return (
    <section className="card stack">
      <div>
        <h2>Akun penghuni (portal)</h2>
        <p className="small muted" style={{ margin: 0 }}>Penghuni login ke portal dengan email & password yang dikirim saat kontrak dibuat. Bila lupa, penghuni bisa reset sendiri lewat link email, atau admin mengubahnya di sini.</p>
      </div>
      <Ok text={msg} />
      <div className="table-wrap"><table>
        <thead><tr><th>Penghuni</th><th>Email login</th><th>Kamar</th><th>Login terakhir</th><th aria-label="Aksi" /></tr></thead>
        <tbody>
          {tenantAccounts.map((t) => (
            <tr key={t.id}>
              <td style={{ fontWeight: 600 }}>{t.name}</td>
              <td className="small">{t.email}</td>
              <td>{t.room} · {propName(t.propertyId)}</td>
              <td className="small">{t.lastLogin === '—' ? <span className="muted">Belum pernah</span> : t.lastLogin}</td>
              <td><button className="btn sm" onClick={() => setResetFor({ name: t.name, email: t.email })}>Ubah password</button></td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="small muted" style={{ margin: 0 }}>Email dikirim dari satu akun pengirim (SMTP) yang diatur di server.</p>
      {resetFor && <ResetPassword who={resetFor} onClose={() => setResetFor(null)} onDone={(m) => { setResetFor(null); setMsg(m); }} />}
    </section>
  );
}

export default function Pengaturan() {
  const [tab, setTab] = useState<Tab>('users');
  return (
    <>
      <PageHead title="Pengguna & Akses" sub="Hanya Super Admin · setiap perubahan tercatat di audit log" />
      <div className="tabs" role="tablist" aria-label="Bagian pengaturan">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={'tab' + (tab === t.id ? ' on' : '')} onClick={() => setTab(t.id)}>{t.label}</button>)}
      </div>
      {tab === 'users' && <UsersTab />}
      {tab === 'roles' && <RolesTab />}
      {tab === 'approval' && <ApprovalTab />}
      {tab === 'tenants' && <TenantsTab />}
    </>
  );
}
