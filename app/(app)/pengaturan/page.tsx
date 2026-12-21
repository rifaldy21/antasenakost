'use client';
import { useEffect, useState, type FormEvent } from 'react';
import Modal from '@/components/Modal';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import type { ApprovalLevel, ApprovalPolicy, PermissionInfo, PropertyRef, RoleList, RoleRow, RoleScope, UserRow } from '@/lib/api/access';
import { STAFF_PERM_LABELS, type Perm } from '@/lib/roles';
import { dateTimeWib, rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { ErrorState, Loading, QueryState } from '@/components/states';
import { useRole } from '@/components/RoleProvider';

const box = { width: 18, height: 18, accentColor: 'var(--wood)' } as const;
const DEFAULT_PERMS: Perm[] = ['room.status', 'checkin', 'ticket.handle'];

const useUsers = () => useQuery({ queryKey: ['users'], queryFn: () => api<UserRow[]>('/users') });
const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: () => api<RoleList>('/roles') });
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

function AddUser({ roles, onDone }: { roles: RoleRow[]; onDone: (msg: string) => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: '', email: '', roleId: roles.find((r) => r.key === 'STAFF')?.id ?? roles[0]?.id ?? '', phone: '' });
  const [pw, setPw] = useState({ pw: '', confirm: '' });
  const [error, setError] = useState('');
  const create = useMutation({
    mutationFn: () => api<UserRow>('/users', { method: 'POST', body: { ...form, phone: form.phone || undefined, password: pw.pw } }),
    onSuccess: (u) => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      void qc.invalidateQueries({ queryKey: ['roles'] });
      onDone(`${u.name} ditambahkan sebagai ${u.roleName} dan bisa langsung masuk dengan ${u.email} serta password yang Anda isi.${u.roleScope === 'PROPERTY' ? ' Atur penugasan propertinya di tabel bawah.' : ''}`);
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
          <select value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.scope === 'GLOBAL' ? 'semua properti' : 'per properti'}</option>)}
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

function UsersTable({ users, roles, onMsg }: { users: UserRow[]; roles: RoleRow[]; onMsg: (m: string, err?: boolean) => void }) {
  const qc = useQueryClient();
  const { def } = useRole();
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<Pick<UserRow, 'isActive' | 'roleId'>> }) => api<UserRow>(`/users/${id}`, { method: 'PATCH', body }),
    onSuccess: (u, v) => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      void qc.invalidateQueries({ queryKey: ['roles'] });
      onMsg(v.body.roleId ? `Peran ${u.name} kini ${u.roleName}. Sesi login lamanya dicabut agar menu & izin baru langsung berlaku.` : `${u.name} ${u.isActive ? 'diperbarui' : 'dinonaktifkan; semua sesinya dicabut'}.`);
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
              <select aria-label={`Peran ${u.name}`} value={u.roleId} disabled={self || patch.isPending}
                onChange={(e) => { const r = roles.find((x) => x.id === e.target.value); if (r && confirm(`Ubah peran ${u.name} menjadi ${r.name}?${r.scope === 'GLOBAL' ? ' Penugasan per propertinya dihapus.' : ''}`)) patch.mutate({ id: u.id, body: { roleId: r.id } }); }}>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </td>
            <td>{u.roleScope === 'PROPERTY' ? u.assignments.map((a) => a.code).join(', ') || '—' : 'Semua'}</td>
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

const SCOPE_LABEL: Record<RoleScope, string> = { GLOBAL: 'Semua properti', PROPERTY: 'Per properti (lewat penugasan)' };

interface RoleForm { name: string; description: string; scope: RoleScope; permissions: Perm[] }
const emptyRole: RoleForm = { name: '', description: '', scope: 'PROPERTY', permissions: [] };

/** Tambah / ubah peran. Peran bawaan: nama & cakupan tetap; Super Admin: izin selalu penuh. */
function RoleModal({ target, catalog, onClose, onMsg }: { target: RoleRow | 'new' | null; catalog: PermissionInfo[]; onClose: () => void; onMsg: (m: string, err?: boolean) => void }) {
  const qc = useQueryClient();
  const role = target && target !== 'new' ? target : null;
  const [f, setF] = useState<RoleForm>(emptyRole);
  const [error, setError] = useState('');
  useEffect(() => {
    setF(role ? { name: role.name, description: role.description ?? '', scope: role.scope, permissions: [...role.permissions] } : emptyRole);
    setError('');
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  const available = catalog.filter((p) => p.scopes.includes(f.scope));
  const removed = role ? role.permissions.filter((p) => !f.permissions.includes(p)) : [];
  const scopeLocked = !!role && (role.isSystem || role.userCount > 0);
  const save = useMutation({
    mutationFn: () => {
      const body = role?.locked
        ? { description: f.description }
        : role?.isSystem
          ? { description: f.description, permissions: f.permissions }
          : { name: f.name, description: f.description, scope: f.scope, permissions: f.permissions };
      return role
        ? api<RoleRow & { trimmedAssignments: number }>(`/roles/${role.id}`, { method: 'PATCH', body })
        : api<RoleRow & { trimmedAssignments?: number }>('/roles', { method: 'POST', body });
    },
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['roles'] });
      void qc.invalidateQueries({ queryKey: ['users'] });
      onMsg(role
        ? `Peran ${r.name} disimpan dan langsung berlaku.${r.trimmedAssignments ? ` ${r.trimmedAssignments} penugasan disesuaikan.` : ''}`
        : `Peran ${r.name} ditambahkan. Pilih peran ini saat menambah atau mengubah pengguna.`);
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const setScope = (scope: RoleScope) =>
    setF((x) => ({ ...x, scope, permissions: x.permissions.filter((p) => catalog.find((c) => c.key === p)?.scopes.includes(scope)) }));
  const toggle = (p: Perm) => setF((x) => ({ ...x, permissions: x.permissions.includes(p) ? x.permissions.filter((y) => y !== p) : [...x.permissions, p] }));
  return (
    <Modal open={!!target} onClose={onClose} wide title={role ? `Ubah peran · ${role.name}` : 'Tambah peran'}
      footer={<><button className="btn" onClick={onClose}>Batal</button><button className="btn primary" disabled={save.isPending || f.name.trim().length < 2} onClick={() => { setError(''); save.mutate(); }}>{save.isPending ? 'Menyimpan…' : 'Simpan peran'}</button></>}>
      <div className="stack">
        <div className="grid g2">
          <label className="field">Nama peran<input value={f.name} disabled={role?.isSystem} maxLength={40} placeholder="mis. Finance, Kasir, Manajer Area" onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="field">Keterangan (opsional)<input value={f.description} maxLength={200} placeholder="Tugas peran ini" onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        </div>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
          <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Cakupan</legend>
          <div className="scope-opts">
            {(['PROPERTY', 'GLOBAL'] as RoleScope[]).map((sc) => (
              <label key={sc} className={'scope-opt' + (f.scope === sc ? ' on' : '') + (scopeLocked ? ' locked' : '')}>
                <input type="radio" name="role-scope" checked={f.scope === sc} disabled={scopeLocked} onChange={() => setScope(sc)} />
                <span><b>{SCOPE_LABEL[sc]}</b><span className="small muted" style={{ display: 'block' }}>{sc === 'GLOBAL' ? 'Izin berlaku di semua properti, seperti Owner.' : 'Izin diberikan per properti di tabel penugasan, seperti Staff.'}</span></span>
              </label>
            ))}
          </div>
          {scopeLocked && <span className="small muted">{role?.isSystem ? 'Cakupan peran bawaan tidak bisa diubah.' : 'Cakupan terkunci karena peran sudah dipakai pengguna.'}</span>}
        </fieldset>
        <div className="stack" style={{ gap: 6 }}>
          <span className="small" style={{ fontWeight: 600 }}>Izin {f.scope === 'PROPERTY' ? '(batas tertinggi; izin per properti diatur di penugasan)' : ''}</span>
          {role?.locked
            ? <div className="alert small">Super Admin selalu memiliki semua izin.</div>
            : (
              <div className="perm-grid">
                {available.map((p) => (
                  <label key={p.key} className="row" style={{ gap: 10, fontSize: 14 }}>
                    <input type="checkbox" style={box} checked={f.permissions.includes(p.key)} onChange={() => toggle(p.key)} />
                    {p.label}
                  </label>
                ))}
              </div>
            )}
        </div>
        {removed.length > 0 && role && role.userCount > 0 && <div className="alert red small">Izin yang dicabut langsung hilang dari {role.userCount} pengguna peran ini{f.scope === 'PROPERTY' ? ' (termasuk di penugasan per properti)' : ''}.</div>}
        {error && <div className="alert red small" role="alert">{error}</div>}
      </div>
    </Modal>
  );
}

/** Daftar peran: bawaan (Super Admin, Owner, Staff) + peran kustom. */
function RolesCard({ data, onMsg }: { data: RoleList; onMsg: (m: string, err?: boolean) => void }) {
  const qc = useQueryClient();
  const [target, setTarget] = useState<RoleRow | 'new' | null>(null);
  const label = (p: Perm) => data.permissions.find((x) => x.key === p)?.label ?? p;
  const del = useMutation({
    mutationFn: (r: RoleRow) => api(`/roles/${r.id}`, { method: 'DELETE' }),
    onSuccess: (_d, r) => { void qc.invalidateQueries({ queryKey: ['roles'] }); onMsg(`Peran ${r.name} dihapus.`); },
    onError: (e) => onMsg(errorMessage(e), true),
  });
  return (
    <section className="card stack">
      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2>Peran & hak akses</h2>
          <p className="small muted" style={{ margin: 0 }}>Buat peran sesuai struktur tim (mis. Finance, Kasir, Manajer Area). Perubahan izin langsung berlaku untuk semua pengguna peran tersebut.</p>
        </div>
        <button className="btn primary" onClick={() => setTarget('new')}>+ Tambah peran</button>
      </div>
      <RoleModal target={target} catalog={data.permissions} onClose={() => setTarget(null)} onMsg={onMsg} />
      <div className="table-wrap"><table>
        <thead><tr><th>Peran</th><th>Cakupan</th><th>Izin</th><th>Pengguna</th><th><span className="sr-only">Aksi</span></th></tr></thead>
        <tbody>{data.roles.map((r) => (
          <tr key={r.id}>
            <td><b>{r.name}</b>{r.isSystem && <span className="chip" style={{ marginLeft: 6, background: 'var(--gold-soft)', color: 'var(--gold-ink)' }}>Bawaan</span>}{r.description && <span className="small muted" style={{ display: 'block' }}>{r.description}</span>}</td>
            <td className="small">{r.scope === 'GLOBAL' ? 'Semua properti' : 'Per properti'}</td>
            <td className="small" style={{ maxWidth: 380, whiteSpace: 'normal' }}>{r.locked ? 'Semua izin' : r.permissions.length ? r.permissions.map(label).join(', ') : <span className="muted">Belum ada izin</span>}</td>
            <td>{r.userCount}</td>
            <td>
              <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <button className="btn sm" onClick={() => setTarget(r)}>Ubah</button>
                {!r.isSystem && <button className="btn sm danger" disabled={del.isPending || r.userCount > 0} title={r.userCount ? 'Pindahkan penggunanya ke peran lain dulu' : undefined} onClick={() => confirm(`Hapus peran ${r.name}?`) && del.mutate(r)}>Hapus</button>}
              </div>
            </td>
          </tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}

/** Tingkat persetujuan pembayaran: urutan penyetuju, mis. Staff → Owner, dengan batas nominal opsional. */
function ApprovalPolicyCard({ roles, onMsg }: { roles: RoleRow[]; onMsg: (m: string, err?: boolean) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['payment-approval-policy'], queryFn: () => api<ApprovalPolicy>('/payment-approval-policy') });
  const [levels, setLevels] = useState<ApprovalLevel[]>([]);
  const [distinct, setDistinct] = useState(true);
  const [error, setError] = useState('');
  const reset = () => {
    if (!q.data) return;
    setLevels(q.data.levels.map((l) => ({ name: l.name, roleIds: [...l.roleIds], minAmount: l.minAmount })));
    setDistinct(q.data.distinctApprovers);
    setError('');
  };
  useEffect(reset, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!q.data && JSON.stringify({ levels, distinct }) !== JSON.stringify({ levels: q.data.levels.map((l) => ({ name: l.name, roleIds: l.roleIds, minAmount: l.minAmount })), distinct: q.data.distinctApprovers });
  const save = useMutation({
    mutationFn: () => api<ApprovalPolicy>('/payment-approval-policy', { method: 'PUT', body: { levels, distinctApprovers: distinct } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['payment-approval-policy'] }); onMsg('Tingkat persetujuan pembayaran disimpan. Berlaku untuk pembayaran yang masuk setelah ini.'); },
    onError: (e) => setError(errorMessage(e)),
  });
  const set = (i: number, patch: Partial<ApprovalLevel>) => { setError(''); setLevels((x) => x.map((l, j) => (j === i ? { ...l, ...patch } : l))); };
  const move = (i: number, d: -1 | 1) => setLevels((x) => { const n = [...x]; [n[i], n[i + d]] = [n[i + d], n[i]]; if (i + d === 0 || i === 0) n[0] = { ...n[0], minAmount: 0 }; return n; });
  const owner = roles.find((r) => r.key === 'OWNER');
  const roleName = (id: string) => roles.find((r) => r.id === id)?.name ?? '(peran dihapus)';
  return (
    <section className="card stack">
      <div>
        <h2>Persetujuan pembayaran bertingkat</h2>
        <p className="small muted" style={{ margin: 0 }}>Pembayaran baru Lunas setelah semua tingkat yang berlaku menyetujui, berurutan dari tingkat 1. Contoh: Staff memverifikasi bukti, lalu Owner memberi persetujuan akhir. Tingkat dengan batas nominal hanya berlaku untuk pembayaran sebesar itu atau lebih.</p>
      </div>
      <QueryState query={q}>
        {() => (
          <>
            <ol className="level-list">
              {levels.map((l, i) => (
                <li key={i} className="level-item">
                  <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <b>Tingkat {i + 1}</b>
                    <div className="row" style={{ gap: 6 }}>
                      <button type="button" className="btn sm" aria-label={`Naikkan tingkat ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                      <button type="button" className="btn sm" aria-label={`Turunkan tingkat ${i + 1}`} disabled={i === levels.length - 1} onClick={() => move(i, 1)}>↓</button>
                      <button type="button" className="btn sm danger" disabled={levels.length === 1} onClick={() => setLevels((x) => x.filter((_, j) => j !== i).map((y, j) => (j === 0 ? { ...y, minAmount: 0 } : y)))}>Hapus</button>
                    </div>
                  </div>
                  <div className="grid g2">
                    <label className="field">Nama tingkat<input value={l.name} maxLength={60} onChange={(e) => set(i, { name: e.target.value })} /></label>
                    <label className="field">Berlaku bila nominal ≥ (Rp)
                      <input inputMode="numeric" disabled={i === 0} value={l.minAmount ? l.minAmount.toLocaleString('id-ID') : ''} placeholder={i === 0 ? 'Semua nominal' : '0 = semua nominal'}
                        onChange={(e) => set(i, { minAmount: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
                    </label>
                  </div>
                  <div className="stack" style={{ gap: 6 }}>
                    <span className="small" style={{ fontWeight: 600 }}>Peran yang boleh menyetujui</span>
                    <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
                      {roles.map((r) => (
                        <label key={r.id} className="row small" style={{ gap: 6 }}>
                          <input type="checkbox" style={box} checked={l.roleIds.includes(r.id)} onChange={() => set(i, { roleIds: l.roleIds.includes(r.id) ? l.roleIds.filter((x) => x !== r.id) : [...l.roleIds, r.id] })} />
                          {r.name}
                        </label>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn" disabled={levels.length >= 5} onClick={() => setLevels((x) => [...x, { name: x.length === 1 ? 'Persetujuan Owner' : `Tingkat ${x.length + 1}`, roleIds: owner ? [owner.id] : [], minAmount: x[x.length - 1]?.minAmount ?? 0 }])}>+ Tambah tingkat</button>
              <label className="row small" style={{ gap: 8 }}>
                <input type="checkbox" style={box} checked={distinct} onChange={(e) => setDistinct(e.target.checked)} />
                Satu orang hanya boleh menyetujui satu tingkat pada pembayaran yang sama
              </label>
            </div>
            <div className="alert small"><div>
              <b>Alur:</b> {levels.map((l, i) => `${i + 1}. ${l.name} (${l.roleIds.map(roleName).join(' / ') || 'belum ada peran'}${l.minAmount ? `, bila ≥ ${rupiah(l.minAmount)}` : ''})`).join(' → ')}.
              <span style={{ display: 'block', marginTop: 4 }} className="muted">Peran per properti (mis. Staff) hanya bisa menyetujui di properti tempat ia ditugaskan dengan izin verifikasi bayar. Pembayaran yang sedang berjalan tetap memakai alur saat diajukan.</span>
            </div></div>
            {error && <div className="alert red small" role="alert">{error}</div>}
            <div className="row" style={{ gap: 8 }}>
              <button className="btn primary" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Menyimpan…' : 'Simpan alur persetujuan'}</button>
              {dirty && <button className="btn" onClick={reset}>Batalkan perubahan</button>}
            </div>
          </>
        )}
      </QueryState>
    </section>
  );
}

type Matrix = Record<string, Perm[]>; // propertyId → izin

/** S1-04: penugasan satu pengguna (peran per properti) di setiap properti; batasnya izin perannya. */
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
            <td style={{ fontWeight: 600 }}>{i === 0 ? <>{user.name}<span className="small muted" style={{ display: 'block', fontWeight: 400 }}>{user.roleName}</span></> : ''}</td>
            <td>{p.name.replace('Kost Living ', '')}</td>
            <td><input type="checkbox" aria-label={`${user.name} ditugaskan di ${p.name}`} checked={!!perms} onChange={() => toggleAssign(p.id)} style={box} /></td>
            {STAFF_PERM_LABELS.map((x) => (
              <td key={x.perm}>
                <input type="checkbox" aria-label={`${user.name} · ${p.name} · ${x.label}`} style={box}
                  disabled={!perms || (!ceiling.includes(x.perm) && !perms.includes(x.perm))}
                  title={!ceiling.includes(x.perm) ? `Tidak termasuk izin peran ${user.roleName}` : undefined}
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

type Tab = 'users' | 'roles' | 'approval' | 'tenants';
const TABS: { id: Tab; label: string }[] = [
  { id: 'users', label: 'Pengguna' },
  { id: 'roles', label: 'Peran & hak akses' },
  { id: 'approval', label: 'Persetujuan pembayaran' },
  { id: 'tenants', label: 'Akun penghuni' },
];

export default function Pengaturan() {
  const users = useUsers();
  const roles = useRoles();
  const properties = useProperties();
  const [tab, setTab] = useState<Tab>('users');
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const onMsg = (text: string, err?: boolean) => { setMsg({ text, err }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const scoped = users.data?.filter((u) => u.roleScope === 'PROPERTY' && u.isActive) ?? [];
  const ceilingOf = (u: UserRow) => roles.data?.roles.find((r) => r.id === u.roleId)?.permissions ?? [];

  return (
    <>
      <PageHead title="Pengguna & Akses" sub="Hanya Super Admin · setiap perubahan tercatat di audit log dan langsung berlaku">
        {tab === 'users' && <button className="btn primary" onClick={() => { setAdding((v) => !v); setMsg(null); }}>{adding ? 'Tutup' : '+ Tambah pengguna'}</button>}
      </PageHead>
      <div className="tabs" role="tablist" aria-label="Bagian pengaturan">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={'tab' + (tab === t.id ? ' on' : '')} onClick={() => { setTab(t.id); setMsg(null); }}>{t.label}</button>)}
      </div>
      {msg && <div className={'alert small ' + (msg.err ? 'red' : 'ok')} role="status">{msg.text}</div>}

      {tab === 'users' && (
        <>
          {adding && roles.data && <AddUser roles={roles.data.roles} onDone={(text) => { setAdding(false); setMsg({ text }); }} />}
          <section className="card stack">
            <h2>Pengguna</h2>
            <QueryState query={users}>{(list) => (roles.data ? <UsersTable users={list} roles={roles.data.roles} onMsg={onMsg} /> : <Loading />)}</QueryState>
          </section>
          <section className="card stack">
            <div>
              <h2>Penugasan per properti</h2>
              <p className="small muted" style={{ margin: 0 }}>Untuk peran yang berlaku per properti (Staff dan peran kustom sejenis). Pengguna hanya melihat dan mengubah data di properti yang dicentang; izinnya bisa berbeda di tiap properti dan tidak bisa melebihi izin perannya.</p>
            </div>
            {users.data && roles.data && properties.data ? (
              scoped.length === 0 ? <p className="muted">Belum ada pengguna aktif dengan peran per properti.</p> : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Pengguna</th><th>Properti</th><th>Ditugaskan</th>{STAFF_PERM_LABELS.map((x) => <th key={x.perm} className="small" style={{ whiteSpace: 'normal', minWidth: 76 }}>{x.label}</th>)}<th><span className="sr-only">Simpan</span></th></tr></thead>
                    <tbody>
                      {scoped.map((u, i) => <AssignmentRows key={u.id} user={u} properties={properties.data} ceiling={ceilingOf(u)} first={i === 0} />)}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              (() => {
                const failed = [users, roles, properties].find((q) => q.error);
                return failed ? <ErrorState error={failed.error} onRetry={() => void failed.refetch()} /> : <Loading />;
              })()
            )}
          </section>
        </>
      )}

      {tab === 'roles' && <QueryState query={roles}>{(d) => <RolesCard data={d} onMsg={onMsg} />}</QueryState>}
      {tab === 'approval' && <QueryState query={roles}>{(d) => <ApprovalPolicyCard roles={d.roles} onMsg={onMsg} />}</QueryState>}
      {tab === 'tenants' && <TenantAccounts onMsg={onMsg} />}
    </>
  );
}
