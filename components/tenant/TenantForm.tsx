'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import { checkNik, type NikCheck } from '@/lib/api/tenant';
import FileUpload from '@/components/FileUpload';

export interface PickedTenant {
  id: string;
  fullName: string;
  blacklisted: boolean;
}

/**
 * S3-02: pendaftaran tenant dengan cek NIK lintas properti saat mengetik.
 * Dipakai di halaman Tenant dan langkah 2 wizard Booking.
 */
export default function TenantForm({
  properties,
  defaultPropertyId,
  onCreated,
  onUseExisting,
}: {
  /** Properti tempat pengguna punya izin `tenant.create`. */
  properties: { id: string; name: string }[];
  defaultPropertyId?: string;
  /** `mail`: status email password portal (null bila email dikosongkan). */
  onCreated: (t: PickedTenant, mail: { sent: boolean; email: string; error?: string } | null) => void;
  /** Bila diisi, NIK yang sudah terdaftar menampilkan tombol "Gunakan data ini". */
  onUseExisting?: (t: PickedTenant) => void;
}) {
  const qc = useQueryClient();
  const [propertyId, setPropertyId] = useState(defaultPropertyId ?? properties[0]?.id ?? '');
  const [form, setForm] = useState({ fullName: '', nik: '', phone: '', email: '', emergencyName: '', emergencyPhone: '' });
  const [ktp, setKtp] = useState<string>();
  const [selfie, setSelfie] = useState<string>();
  const [uploadKey, setUploadKey] = useState(0);
  const [check, setCheck] = useState<NikCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    if (defaultPropertyId) setPropertyId(defaultPropertyId);
  }, [defaultPropertyId]);

  // Cek NIK setelah 16 digit, dengan jeda 400 ms (debounce).
  useEffect(() => {
    setCheck(null);
    if (form.nik.length !== 16) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      setChecking(true);
      checkNik(form.nik, ctl.signal)
        .then(setCheck)
        .catch(() => undefined)
        .finally(() => setChecking(false));
    }, 400);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [form.nik]);

  const save = useMutation({
    mutationFn: () =>
      api<{ id: string; portalPasswordSent: boolean; mailError?: string }>('/tenants', {
        method: 'POST',
        body: {
          propertyId,
          ...form,
          email: form.email.trim() || undefined,
          emergencyName: form.emergencyName || undefined,
          emergencyPhone: form.emergencyPhone || undefined,
          ktpPhotoId: ktp,
          selfiePhotoId: selfie,
        },
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['tenants'] });
      const email = form.email.trim().toLowerCase();
      onCreated({ id: r.id, fullName: form.fullName, blacklisted: false }, email ? { sent: r.portalPasswordSent, email, error: r.mailError } : null);
      setForm({ fullName: '', nik: '', phone: '', email: '', emergencyName: '', emergencyPhone: '' });
      setKtp(undefined);
      setSelfie(undefined);
      setUploadKey((k) => k + 1);
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const submit = () => {
    if (form.fullName.trim().length < 3) return setError('Isi nama lengkap sesuai KTP.');
    if (form.nik.length !== 16) return setError('NIK harus 16 digit.');
    if (check?.registered) return setError('NIK sudah terdaftar. Gunakan data tenant yang ada.');
    if (!/^(\+?62|0)8\d{8,12}$/.test(form.phone.replace(/[\s-]/g, ''))) return setError('No. HP harus diawali 08 dan berisi 10–14 digit.');
    if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) return setError('Format email tidak valid.');
    if (!ktp || !selfie) return setError('Unggah foto KTP dan foto diri terlebih dahulu.');
    setError('');
    save.mutate();
  };

  const hit = check?.tenant;
  return (
    <div className="stack">
      <div className="grid g3">
        {properties.length > 1 && (
          <label className="field">
            Properti
            <select value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field">Nama lengkap<input value={form.fullName} onChange={set('fullName')} placeholder="Sesuai KTP" autoComplete="off" /></label>
        <label className="field">
          NIK
          <input inputMode="numeric" maxLength={16} value={form.nik} onChange={(e) => setForm((f) => ({ ...f, nik: e.target.value.replace(/\D/g, '') }))} placeholder="16 digit" autoComplete="off" />
          <span className="small muted">{form.nik.length}/16{checking ? ' · memeriksa…' : check && !check.registered ? ' · NIK belum terdaftar ✓' : ''}</span>
        </label>
        <label className="field">No. HP<input inputMode="tel" value={form.phone} onChange={set('phone')} placeholder="08xx" autoComplete="off" /></label>
        <label className="field">
          Email (login portal)
          <input type="email" value={form.email} onChange={set('email')} placeholder="nama@email.com" autoComplete="off" />
          <span className="small muted">Password portal dikirim otomatis ke email ini.</span>
        </label>
        <label className="field">Kontak darurat (nama)<input value={form.emergencyName} onChange={set('emergencyName')} placeholder="Nama & hubungan" /></label>
        <label className="field">Kontak darurat (no. HP)<input inputMode="tel" value={form.emergencyPhone} onChange={set('emergencyPhone')} placeholder="08xx" /></label>
      </div>
      <div className="grid g2" key={uploadKey}>
        <FileUpload label="Foto KTP (kamera belakang)" purpose="ktp" capture="environment" onChange={(ids) => setKtp(ids[0])} />
        <FileUpload label="Foto diri (kamera depan)" purpose="selfie" capture="user" onChange={(ids) => setSelfie(ids[0])} />
      </div>
      {hit?.blacklisted && (
        <div className="alert red" role="alert">
          <b style={{ color: '#991b1b' }}>NIK ini masuk blacklist</b> atas nama {hit.fullName}
          {hit.blacklistReason ? ` — ${hit.blacklistReason}` : ''}. Booking hanya bisa dilanjutkan dengan persetujuan Owner.
        </div>
      )}
      {hit && (
        <div className={'alert row between ' + (hit.blacklisted ? '' : 'ok')} role="status">
          <span>
            NIK sudah terdaftar atas nama <b>{hit.fullName}</b> ({hit.phoneMasked}). Gunakan data yang ada.
          </span>
          {onUseExisting && (
            <button className="btn sm" onClick={() => onUseExisting({ id: hit.id, fullName: hit.fullName, blacklisted: hit.blacklisted })}>
              Gunakan data ini
            </button>
          )}
        </div>
      )}
      {error && <div className="alert red small" role="alert">{error}</div>}
      <div>
        <button className="btn primary" onClick={submit} disabled={save.isPending || !!hit}>
          {save.isPending ? 'Menyimpan…' : 'Simpan tenant'}
        </button>
      </div>
    </div>
  );
}
