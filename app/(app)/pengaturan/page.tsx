'use client';
import { useEffect, useState, type FormEvent } from 'react';
import Modal from '@/components/Modal';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import { API_ROLE_LABEL, type Ceiling, type PropertyRef, type UserRow } from '@/lib/api/access';
import { STAFF_PERM_LABELS, type ApiRole, type Perm } from '@/lib/roles';
import { dateTimeWib } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { ErrorState, Loading, QueryState } from '@/components/states';
import { useRole } from '@/components/RoleProvider';

const box = { width: 18, height: 18, accentColor: 'var(--wood)' } as const;
const DEFAULT_PERMS: Perm[] = ['room.status', 'checkin', 'ticket.handle'];

const useUsers = () => useQuery({ queryKey: ['users'], queryFn: () => api<UserRow[]>('/users') });
const useCeiling = () => useQuery({ queryKey: ['staff-ceiling'], queryFn: () => api<Ceiling>('/roles/staff/ceiling') });
const useProperties = () => useQuery({ queryKey: ['properties'], queryFn: () => api<PropertyRef[]>('/properties') });

/** Status yang mudah dibaca: belum punya password = akun lama dari undangan yang belum dipakai. */
const statusOf = (u: UserRow) => (!u.isActive ? 'Nonaktif' : !u.activated ? 'Belum ada password' : 'Aktif');

/** Aturan password sama dengan backend: minimal 8 karakter, berisi huruf dan angka. */
const passwordProblem = (pw: string, confirm: string) =>
  pw.length < 8 ? 'Password minimal 8 karakter.' : !/[A-Za-z]/.test(pw) || !/\d/.test(pw) ? 'Password harus mengandung huruf dan angka.' : pw !== confirm ? 'Ulangi password belum sama.' : '';

function PasswordFields({ pw, confirm, onChange }: { pw: string; confirm: string; onChange: (pw: string, confirm: string) => void }) {
  const [show, setShow] = useState(false);
  return (
    <>
      <label className="field">Password<input type={show ? 'text' : 'password'} autoComplete="new-password" required value={pw} onChange={(e) => onChange(e.target.value, confirm)} /></label>
      <label className="field">Ulangi password<input type={show ? 'text' : 'password'} autoComplete="new-password" required value={confirm} onChange={(e) => onChange(pw, e.target.value)} /></label>
      <label className="row small" style={{ gap: 8, gridColumn: '1 / -1' }}>
        <input type="checkbox" style={box} checked={show} onChange={(e) => setShow(e.target.checked)} /> Tampilkan password · minimal 8 karakter, berisi huruf dan angka
      </label>
    </>
  );
}

/** Super Admin mengisi password baru untuk pengguna; semua sesi lamanya dicabut. */
/** Target ganti password: pengguna (`/users/:id/password`) atau penghuni (`/tenant-accounts/:id/password`). */
interface PwTarget { name: string; url: string; tenant?: boolean }

function ChangePassword({ target, onClose, onMsg }: { target: PwTarget | null; onClose: () => void; onMsg: (m: string, err?: boolean) => void }) {
  const qc = useQueryClient();
  const [pw, setPw] = useState({ pw: '', confirm: '' });
  const [error, setError] = useState('');
  useEffect(() => { setPw({ pw: '', confirm: '' }); setError(''); }, [target]);
  const save = useMutation({
    mutationFn: () => api(target!.url, { method: 'PUT', body: { password: pw.pw } }),
    onSuccess: () => {
      if (target!.tenant) void qc.invalidateQueries({ queryKey: ['tenant-accounts'] });
      onMsg(`Password ${target!.name} diganti. Sesi login lamanya dicabut; sampaikan password baru secara langsung.`);
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const submit = () => {
    const p = passwordProblem(pw.pw, pw.confirm);
    if (p) return setError(p);
    setError('');
    save.mutate();
  };
  return (
    <Modal open={!!target} onClose={onClose} title={`Ubah password · ${target?.name ?? ''}`}
      footer={<><button className="btn" onClick={onClose}>Batal</button><button className="btn primary" disabled={save.isPending} onClick={submit}>{save.isPending ? 'Menyimpan…' : 'Simpan password'}</button></>}>
      <div className="grid g2">
        <PasswordFields pw={pw.pw} confirm={pw.confirm} onChange={(p, c) => { setError(''); setPw({ pw: p, confirm: c }); }} />
      </div>
      {error && <div className="alert red small" role="alert" style={{ marginTop: 10 }}>{error}</div>}
    </Modal>
  );
}

function AddUser({ onDone }: { onDone: (msg: string) => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: '', email: '', role: 'STAFF' as ApiRole, phone: '' });
  const [pw, setPw] = useState({ pw: '', confirm: '' });
  const [error, setError] = useState('');
  const create = useMutation({
    mutationFn: () => api<UserRow>('/users', { method: 'POST', body: { ...form, phone: form.phone || undefined, password: pw.pw } }),
    onSuccess: (u) => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      onDone(`${u.name} ditambahkan dan bisa langsung masuk dengan ${u.email} serta password yang Anda isi.${u.role === 'STAFF' ? ' Atur penugasan propertinya di tabel bawah.' : ''}`);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const p = passwordProblem(pw.pw, pw.confirm);
    if (p) return setError(p);
    setError('');
    create.mutate();
  };
  return (
    <form className="card stack" onSubmit={submit}>
      <h2>Tambah pengguna</h2>
      <div className="grid g2">
        <label className="field">Nama<input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field">Email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label className="field">Peran
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as ApiRole })}>
            {(Object.keys(API_ROLE_LABEL) as ApiRole[]).map((r) => <option key={r} value={r}>{API_ROLE_LABEL[r]}</option>)}
          </select>
        </label>
        <label className="field">No. HP (opsional)<input inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="08…" /></label>
        <PasswordFields pw={pw.pw} confirm={pw.confirm} onChange={(p, c) => setPw({ pw: p, confirm: c })} />
      </div>
      {error && <div className="alert red small" role="alert">{error}</div>}
      <div className="row"><button className="btn primary" disabled={create.isPending}>{create.isPending ? 'Menyimpan…' : 'Simpan pengguna'}</button></div>
    </form>
  );
}

function UsersTable({ users, onMsg }: { users: UserRow[]; onMsg: (m: string, err?: boolean) => void }) {
  const qc = useQueryClient();
  const { def } = useRole();
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<Pick<UserRow, 'isActive' | 'role'>> }) => api<UserRow>(`/users/${id}`, { method: 'PATCH', body }),
    onSuccess: (u) => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      onMsg(`${u.name} ${u.isActive ? 'diperbarui' : 'dinonaktifkan; semua sesinya dicabut'}.`);
    },
    onError: (e) => onMsg(errorMessage(e), true),
  });
  const [pwUser, setPwUser] = useState<PwTarget | null>(null);
  return (
    <div className="table-wrap">
      <ChangePassword target={pwUser} onClose={() => setPwUser(null)} onMsg={onMsg} />
      <table>
      <thead><tr><th>Nama</th><th>Peran</th><th>Properti</th><th>Status</th><th>Login terakhir</th><th><span className="sr-only">Aksi</span></th></tr></thead>
      <tbody>{users.map((u) => {
        const self = u.id === def.uid;
        return (
          <tr key={u.id}>
            <td><b>{u.name}</b><span className="small muted" style={{ display: 'block' }}>{u.email}</span></td>
            <td>
              <select aria-label={`Peran ${u.name}`} value={u.role} disabled={self || patch.isPending} onChange={(e) => patch.mutate({ id: u.id, body: { role: e.target.value as ApiRole } })}>
                {(Object.keys(API_ROLE_LABEL) as ApiRole[]).map((r) => <option key={r} value={r}>{API_ROLE_LABEL[r]}</option>)}
              </select>
            </td>
            <td>{u.role === 'STAFF' ? u.assignments.map((a) => a.code).join(', ') || '—' : 'Semua'}</td>
            <td>{statusOf(u)}</td>
            <td className="small">{u.lastLoginAt ? dateTimeWib(u.lastLoginAt) : '—'}</td>
            <td>
              <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                {u.isActive && <button className="btn sm" onClick={() => setPwUser({ name: u.name, url: `/users/${u.id}/password` })}>{u.activated ? 'Ubah password' : 'Isi password'}</button>}
                {!self && (u.isActive
                  ? <button className="btn sm danger" disabled={patch.isPending} onClick={() => confirm(`Nonaktifkan ${u.name}? Semua sesi login-nya langsung dicabut.`) && patch.mutate({ id: u.id, body: { isActive: false } })}>Nonaktifkan</button>
                  : <button className="btn sm" disabled={patch.isPending} onClick={() => patch.mutate({ id: u.id, body: { isActive: true } })}>Aktifkan</button>)}
              </div>
            </td>
          </tr>
        );
      })}</tbody>
      </table>
    </div>
  );
}

interface TenantAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  status: string;
  hasPassword: boolean;
  canLogin: boolean;
  room: { number: string; propertyCode: string; propertyName: string } | null;
  lastLoginAt: string | null;
}

/** Akun portal penghuni: Super Admin bisa mengganti password secara manual atau mengirim password baru ke email. */
function TenantAccounts({ onMsg }: { onMsg: (m: string, err?: boolean) => void }) {
  const q = useQuery({ queryKey: ['tenant-accounts'], queryFn: () => api<TenantAccount[]>('/tenant-accounts') });
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<PwTarget | null>(null);
  const email = useMutation({
    mutationFn: (t: TenantAccount) => api<{ email: string }>(`/tenants/${t.id}/portal-password`, { method: 'POST' }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['tenant-accounts'] });
      onMsg(`Password portal baru dikirim ke ${r.email}. Password lama tidak berlaku lagi.`);
    },
    onError: (e) => onMsg(errorMessage(e), true),
  });
  const statusOfTenant = (t: TenantAccount) =>
    t.status === 'BLACKLISTED' ? 'Blacklist' : !t.hasPassword ? 'Belum ada password' : !t.room ? 'Tidak ada kontrak aktif' : 'Aktif';
  return (
    <section className="card stack">
      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2>Akun penghuni (portal)</h2>
          <p className="small muted" style={{ margin: 0 }}>Penghuni yang punya email login. Email penghuni diisi dari menu Tenant → Edit data. Portal hanya bisa dipakai selama kontrak berjalan.</p>
        </div>
        <label className="search" style={{ flex: '0 1 260px' }}><span className="sr-only">Cari penghuni</span><input type="search" placeholder="Cari nama / email…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      </div>
      <ChangePassword target={target} onClose={() => setTarget(null)} onMsg={onMsg} />
      <QueryState query={q}>
        {(list) => {
          const s = search.trim().toLowerCase();
          const rows = s ? list.filter((t) => t.fullName.toLowerCase().includes(s) || t.email.includes(s)) : list;
          if (list.length === 0) return <p className="muted">Belum ada penghuni dengan email login.</p>;
          if (rows.length === 0) return <p className="muted">Tidak ada yang cocok dengan “{search}”.</p>;
          return (
            <div className="table-wrap"><table>
              <thead><tr><th>Penghuni</th><th>Kamar</th><th>Status portal</th><th>Login terakhir</th><th><span className="sr-only">Aksi</span></th></tr></thead>
              <tbody>{rows.map((t) => (
                <tr key={t.id}>
                  <td><b>{t.fullName}</b><span className="small muted" style={{ display: 'block' }}>{t.email}</span></td>
                  <td>{t.room ? `${t.room.number} · ${t.room.propertyName.replace('Kost Living ', '')}` : '—'}</td>
                  <td>{statusOfTenant(t)}</td>
                  <td className="small">{t.lastLoginAt ? dateTimeWib(t.lastLoginAt) : '—'}</td>
                  <td>
                    {t.status !== 'BLACKLISTED' && (
                      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <button className="btn sm" onClick={() => setTarget({ name: t.fullName, url: `/tenant-accounts/${t.id}/password`, tenant: true })}>{t.hasPassword ? 'Ubah password' : 'Isi password'}</button>
                        <button className="btn sm" disabled={email.isPending} onClick={() => confirm(`Kirim password portal baru ke ${t.email}? Password lama tidak berlaku lagi.`) && email.mutate(t)}>Kirim ke email</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
          );
        }}
      </QueryState>
    </section>
  );
}

/** S1-05: batas izin tertinggi untuk peran Staff (9 izin operasional). */
function CeilingCard({ ceiling }: { ceiling: Ceiling }) {
  const qc = useQueryClient();
  const [perms, setPerms] = useState<Perm[]>(ceiling.permissions);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  useEffect(() => setPerms(ceiling.permissions), [ceiling.permissions]);
  const removed = ceiling.permissions.filter((p) => !perms.includes(p));
  const save = useMutation({
    mutationFn: () => api<{ trimmedAssignments: number }>('/roles/staff/ceiling', { method: 'PUT', body: { permissions: perms } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['staff-ceiling'] });
      void qc.invalidateQueries({ queryKey: ['users'] });
      setMsg({ text: r.trimmedAssignments ? `Tersimpan. ${r.trimmedAssignments} penugasan staff disesuaikan.` : 'Tersimpan.' });
    },
    onError: (e) => setMsg({ text: errorMessage(e), err: true }),
  });
  return (
    <div className="card stack">
      <h2>Batas maksimal peran Staff</h2>
      <p className="small muted" style={{ margin: 0 }}>Izin tertinggi yang boleh diberikan ke staff. Izin per properti diatur di tabel penugasan.</p>
      <div className="stack" style={{ gap: 8 }}>
        {STAFF_PERM_LABELS.map((x) => (
          <label key={x.perm} className="row" style={{ gap: 10, fontSize: 14 }}>
            <input type="checkbox" style={box} checked={perms.includes(x.perm)} onChange={() => { setMsg(null); setPerms((p) => (p.includes(x.perm) ? p.filter((y) => y !== x.perm) : [...p, x.perm])); }} />
            {x.label}
          </label>
        ))}
      </div>
      {removed.length > 0 && <div className="alert red small">Izin yang dicabut juga akan dihapus dari semua staff yang memilikinya.</div>}
      <div className="row">
        <button className="btn primary" disabled={save.isPending} onClick={() => save.mutate()}>Simpan batas izin</button>
        {msg && <span className="small" role="status" style={{ color: msg.err ? 'var(--red)' : 'var(--green)' }}>{msg.text}</span>}
      </div>
    </div>
  );
}

type Matrix = Record<string, Perm[]>; // propertyId → izin

/** S1-04: penugasan satu staff di setiap properti. */
function AssignmentRows({ user, properties, ceiling, first }: { user: UserRow; properties: PropertyRef[]; ceiling: Perm[]; first: boolean }) {
  const qc = useQueryClient();
  const initial = (): Matrix => Object.fromEntries(user.assignments.map((a) => [a.propertyId, [...a.permissions]]));
  const [m, setM] = useState<Matrix>(initial);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  useEffect(() => setM(initial()), [user]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(m) !== JSON.stringify(initial());
  const save = useMutation({
    mutationFn: () => api(`/users/${user.id}/assignments`, { method: 'PUT', body: { assignments: Object.entries(m).map(([propertyId, permissions]) => ({ propertyId, permissions })) } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      setMsg({ text: 'Tersimpan · langsung berlaku' });
    },
    onError: (e) => setMsg({ text: errorMessage(e), err: true }),
  });
  const toggleAssign = (pid: string) => { setMsg(null); setM((x) => { const n = { ...x }; if (n[pid]) delete n[pid]; else n[pid] = DEFAULT_PERMS.filter((p) => ceiling.includes(p)); return n; }); };
  const togglePerm = (pid: string, perm: Perm) => { setMsg(null); setM((x) => ({ ...x, [pid]: x[pid].includes(perm) ? x[pid].filter((p) => p !== perm) : [...x[pid], perm] })); };

  return (
    <>
      {properties.map((p, i) => {
        const perms = m[p.id];
        return (
          <tr key={user.id + p.id} style={i === 0 && !first ? { borderTop: '2px solid var(--line-2)' } : undefined}>
            <td style={{ fontWeight: 600 }}>{i === 0 ? user.name : ''}</td>
            <td>{p.name.replace('Kost Living ', '')}</td>
            <td><input type="checkbox" aria-label={`${user.name} ditugaskan di ${p.name}`} checked={!!perms} onChange={() => toggleAssign(p.id)} style={box} /></td>
            {STAFF_PERM_LABELS.map((x) => (
              <td key={x.perm}>
                <input type="checkbox" aria-label={`${user.name} · ${p.name} · ${x.label}`} style={box}
                  disabled={!perms || (!ceiling.includes(x.perm) && !perms.includes(x.perm))}
                  title={!ceiling.includes(x.perm) ? 'Di atas batas izin Staff' : undefined}
                  checked={!!perms?.includes(x.perm)} onChange={() => togglePerm(p.id, x.perm)} />
              </td>
            ))}
            <td>
              {i === 0 && (
                <div className="stack" style={{ gap: 4 }}>
                  <button className="btn sm primary" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>Simpan</button>
                  {msg && <span className="small" role="status" style={{ color: msg.err ? 'var(--red)' : 'var(--green)', maxWidth: 180 }}>{msg.text}</span>}
                </div>
              )}
            </td>
          </tr>
        );
      })}
    </>
  );
}

export default function Pengaturan() {
  const users = useUsers();
  const ceiling = useCeiling();
  const properties = useProperties();
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const staff = users.data?.filter((u) => u.role === 'STAFF' && u.isActive) ?? [];

  return (
    <>
      <PageHead title="Pengguna & Akses" sub="Hanya Super Admin · setiap perubahan tercatat di audit log dan langsung berlaku">
        <button className="btn primary" onClick={() => { setAdding((v) => !v); setMsg(null); }}>{adding ? 'Tutup' : '+ Tambah pengguna'}</button>
      </PageHead>
      {msg && <div className={'alert small ' + (msg.err ? 'red' : 'ok')} role="status">{msg.text}</div>}
      {adding && <AddUser onDone={(text) => { setAdding(false); setMsg({ text }); }} />}
      <section className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <h2>Pengguna</h2>
          <QueryState query={users}>{(list) => <UsersTable users={list} onMsg={(text, err) => setMsg({ text, err })} />}</QueryState>
        </div>
        <QueryState query={ceiling}>{(c) => <CeilingCard ceiling={c} />}</QueryState>
      </section>
      <TenantAccounts onMsg={(text, err) => { setMsg({ text, err }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
      <section className="card stack">
        <div>
          <h2>Penugasan staff per properti</h2>
          <p className="small muted" style={{ margin: 0 }}>Staff hanya melihat dan mengubah data di properti yang dicentang. Izin bisa berbeda di tiap properti dan tidak bisa melebihi batas peran Staff.</p>
        </div>
        {users.data && ceiling.data && properties.data ? (
          staff.length === 0 ? <p className="muted">Belum ada staff aktif.</p> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Staff</th><th>Properti</th><th>Ditugaskan</th>{STAFF_PERM_LABELS.map((x) => <th key={x.perm} className="small" style={{ whiteSpace: 'normal', minWidth: 76 }}>{x.label}</th>)}<th><span className="sr-only">Simpan</span></th></tr></thead>
                <tbody>
                  {staff.map((u, i) => <AssignmentRows key={u.id} user={u} properties={properties.data} ceiling={ceiling.data.permissions} first={i === 0} />)}
                </tbody>
              </table>
            </div>
          )
        ) : (
          (() => {
            const failed = [users, ceiling, properties].find((q) => q.error);
            return failed ? <ErrorState error={failed.error} onRetry={() => void failed.refetch()} /> : <Loading />;
          })()
        )}
      </section>
    </>
  );
}
