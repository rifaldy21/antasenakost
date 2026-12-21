'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { QueryState } from '@/components/states';
import Modal from '@/components/Modal';
import { Gallery } from '@/components/room/Gallery';
import { FacilityList, sortFacilities } from '@/components/room/facilities';
import imgOutside from '@/assets/img-kost/Antasena_Outside.png';

declare global {
  namespace JSX {
    interface IntrinsicElements {
      [elementName: string]: any;
    }
    interface ElementChildrenAttribute {
      children: {};
    }
  }
}

/**
 * Respons GET /public/properties (backend/src/public/public.service.ts). Sengaja tanpa harga.
 * `photos` berisi URL sementara (±5 menit) ke foto yang diunggah pengelola.
 */
interface PublicRoom { number: string; floor: number; area: number; available: boolean }
interface PublicRoomType {
  id: string;
  name: string;
  area: { min: number; max: number } | null;
  facilities: string[];
  floors: number[];
  total: number;
  available: number;
  rooms: PublicRoom[];
  /** Foto dari kamar-kamar bertipe ini. */
  photos: string[];
}
interface PublicProperty {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string;
  mapsUrl: string | null;
  floors: number;
  facilities: string[];
  /** Foto properti (gedung, area bersama). */
  photos: string[];
  contact: { name: string | null; whatsapp: string | null };
  totalRooms: number;
  availableRooms: number;
  roomTypes: PublicRoomType[];
}
/** Foto tipe kamar lebih dulu, lalu foto properti yang sama; tidak pernah dari properti/tipe lain. */
interface Listing { p: PublicProperty; t: PublicRoomType; photos: string[] }

/** URL foto berlaku ±5 menit: muat ulang data sebelum kedaluwarsa. */
const PHOTO_REFRESH_MS = 4 * 60_000;
const waLink = (number: string, text: string) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
const areaText = (a: PublicRoomType['area']) => (!a ? '—' : a.min === a.max ? `${a.min} m²` : `${a.min}–${a.max} m²`);
const floorText = (f: number[]) => (f.length === 1 ? `${f[0]}` : `${Math.min(...f)}–${Math.max(...f)}`);
const shortCity = (city: string) => city.split(',')[0];
/** Alamat + kota, tanpa mengulang kota yang sudah tertulis di alamat. */
const fullAddress = (p: { address: string; city: string }) =>
  p.address.toLowerCase().includes(shortCity(p.city).toLowerCase()) ? p.address : `${p.address}, ${p.city}`;
/** "Kost Living Bogor" → "Bogor" (untuk filter; beberapa properti bisa sekota). */
const shortName = (name: string) => name.replace(/^kost\s+(living\s+)?/i, '') || name;
const SHORT_FAC: Record<string, string> = { 'Kamar mandi dalam': 'K. Mandi Dalam', 'Kasur single': 'Kasur Single', 'Kasur double': 'Kasur Double', 'Meja kerja': 'Meja Kerja' };
const facLine = (list: string[]) => sortFacilities(list).map((f) => SHORT_FAC[f] ?? f).join(' · ');

function WaIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

function ContactButton({ p, type, small }: { p: PublicProperty; type?: string; small?: boolean }) {
  const wa = p.contact.whatsapp;
  const cls = 'btn primary pub-wa' + (small ? ' sm' : '');
  if (!wa) return <button type="button" className={cls} disabled title="Nomor WhatsApp admin belum tersedia">Hubungi Kami</button>;
  const text = `Halo Admin ${p.name}, saya ingin menanyakan ketersediaan kamar${type ? ` tipe ${type}` : ''}.`;
  return (
    <a className={cls} href={waLink(wa, text)} target="_blank" rel="noopener noreferrer" aria-label={`Hubungi admin ${p.name} lewat WhatsApp${type ? ` tentang tipe ${type}` : ''}`}>
      <WaIcon /> Hubungi Kami
    </a>
  );
}

function Availability({ t, onPhoto }: { t: PublicRoomType; onPhoto?: boolean }) {
  if (!t.available) return <span className={'pub-left none' + (onPhoto ? ' on-photo' : '')}>Sedang penuh</span>;
  return <span className={'pub-left' + (onPhoto ? ' on-photo' : '')}>{t.available === 1 ? 'Sisa 1 kamar' : `Sisa ${t.available} kamar`}</span>;
}

function NoPhoto() {
  return (
    <div className="gallery-empty">
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-8 8" /></svg>
      <span>Belum ada foto</span>
    </div>
  );
}

/** Kartu ringkas di baris geser; klik membuka detail. */
function ListingCard({ l, onOpen }: { l: Listing; onOpen: () => void; key?: string }) {
  const { p, t } = l;
  return (
    <li className="pub-card">
      <button type="button" className="pub-card-btn" onClick={onOpen} aria-label={`Lihat detail ${p.name} tipe ${t.name}`}>
        <div className="pub-card-photo">
          {l.photos[0] ? <img src={l.photos[0]} alt="" loading="lazy" className="pub-card-img" /> : <NoPhoto />}
          <img src="/emblem.png" alt="" width={20} height={20} className="pub-card-mark" />
          {l.photos.length > 0 && <span className="pub-card-count" aria-hidden="true">{l.photos.length} foto</span>}
        </div>
        <div className="pub-card-body">
          <div className="pub-card-meta">
            <span className="pub-tag">{t.name}</span>
            <Availability t={t} />
          </div>
          <span className="pub-card-title">{p.name} Tipe {t.name}</span>
          <b className="pub-card-loc">{shortCity(p.city)}</b>
          <span className="pub-card-facs">{facLine(t.facilities) || 'Fasilitas segera diperbarui'}</span>
          <span className="pub-card-spec">
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" /></svg>
            {areaText(t.area)} · Lantai {floorText(t.floors)}
          </span>
          <span className="pub-card-cta">Lihat detail</span>
        </div>
      </button>
    </li>
  );
}

/** Baris kartu yang bisa digeser, dengan tombol panah di layar lebar. */
function Carousel({ children, label }: { children: React.ReactNode; label: string }) {
  const ref = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });
  const update = () => {
    const el = ref.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  };
  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [children]);
  const go = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <div className="pub-carousel">
      <ul ref={ref} className="pub-track" aria-label={label} onScroll={update}>{children}</ul>
      {!edge.start && <button type="button" className="pub-arrow prev" aria-label="Geser ke kiri" onClick={() => go(-1)}>‹</button>}
      {!edge.end && <button type="button" className="pub-arrow next" aria-label="Geser ke kanan" onClick={() => go(1)}>›</button>}
    </div>
  );
}

function ListingDetail({ l, onClose }: { l: Listing | null; onClose: () => void }) {
  if (!l) return <Modal open={false} onClose={onClose} title="" children={null} />;
  const { p, t } = l;
  return (
    <Modal open wide onClose={onClose} title={`${p.name} Tipe ${t.name}`} footer={<><button type="button" className="btn" onClick={onClose}>Tutup</button><ContactButton p={p} type={t.name} /></>} children={(
      <div className="room-preview">
        <div className="stack" style={{ gap: 6 }}>
          <Gallery urls={l.photos} alt={`${p.name} tipe ${t.name}`} />
          {l.photos.length > 0 && (
            <span className="small muted">
              {[t.photos.length && `${t.photos.length} foto kamar ${t.name}`, p.photos.length && `${p.photos.length} foto ${p.name}`].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>
        <div className="stack" style={{ gap: 14 }}>
          <div className="stack" style={{ gap: 4 }}>
            <div className="room-preview-kicker">{t.name} · {shortCity(p.city)}</div>
            <h3 className="room-preview-title">{p.name}</h3>
            <p className="small muted" style={{ margin: 0 }}>
              {fullAddress(p)}
              {p.mapsUrl && <> · <a href={p.mapsUrl} target="_blank" rel="noopener noreferrer">Lihat di peta</a></>}
            </p>
            <div><Availability t={t} /></div>
          </div>
          <div className="room-specs">
            <div><span>Luas kamar</span><b>{areaText(t.area)}</b></div>
            <div><span>Lantai</span><b>{floorText(t.floors)}</b></div>
            <div><span>Kamar tersedia</span><b>{t.available} dari {t.total}</b></div>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <h4 className="room-preview-sub">Fasilitas kamar</h4>
            <FacilityList items={t.facilities} />
          </div>
          {p.facilities.length > 0 && (
            <div className="stack" style={{ gap: 8 }}>
              <h4 className="room-preview-sub">Fasilitas bersama</h4>
              <FacilityList items={p.facilities} />
            </div>
          )}
          <div className="stack" style={{ gap: 8 }}>
            <h4 className="room-preview-sub">Daftar kamar</h4>
            <ul className="pub-room-grid">
              {t.rooms.map((r) => (
                <li key={r.number} className={r.available ? 'ok' : ''} title={`Kamar ${r.number} · lantai ${r.floor} · ${r.area} m²`}>
                  <b>{r.number}</b>
                  <span>{r.available ? 'Tersedia' : 'Terisi'}</span>
                </li>
              ))}
            </ul>
          </div>
          {p.contact.name && <span className="small muted">Admin {p.name}: {p.contact.name}</span>}
        </div>
      </div>
    )} />
  );
}

function Catalog({ props }: { props: PublicProperty[] }) {
  const [filter, setFilter] = useState<string>('all');
  const listings = useMemo<Listing[]>(
    () => props.flatMap((p) => p.roomTypes.map((t) => ({ p, t, photos: [...t.photos, ...p.photos] }))),
    [props],
  );
  // Detail bisa dibuka lewat tautan /kost?tipe=<id> (mis. dibagikan admin ke calon penghuni).
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => { setOpenId(new URLSearchParams(window.location.search).get('tipe')); }, []);
  const open = listings.find((l) => l.t.id === openId) ?? null;
  const setOpen = (l: Listing | null) => {
    setOpenId(l?.t.id ?? null);
    const url = new URL(window.location.href);
    if (l) url.searchParams.set('tipe', l.t.id);
    else url.searchParams.delete('tipe');
    window.history.replaceState(null, '', url);
  };
  const shown = filter === 'all' ? listings : listings.filter((l) => l.p.id === filter);
  // Yang masih ada kamar kosong tampil lebih dulu.
  const sorted = [...shown].sort((a, b) => Number(b.t.available > 0) - Number(a.t.available > 0));

  return (
    <>
      <section className="stack pub-section" aria-labelledby="pilihan-kamar">
        <div className="pub-section-head">
          <div>
            <h2 id="pilihan-kamar" className="pub-section-title serif">Pilihan kamar</h2>
            <p className="small muted" style={{ margin: 0 }}>Klik kartu untuk melihat foto lengkap dan fasilitas.</p>
          </div>
          {props.length > 1 && (
            <div className="pub-filter" role="group" aria-label="Pilih properti">
              <button type="button" className={filter === 'all' ? 'on' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Semua</button>
              {props.map((p) => (
                <button key={p.id} type="button" className={filter === p.id ? 'on' : ''} aria-pressed={filter === p.id} onClick={() => setFilter(p.id)}>{shortName(p.name)}</button>
              ))}
            </div>
          )}
        </div>
        {sorted.length ? (
          <Carousel label="Pilihan kamar">
            {sorted.map((l) => <ListingCard key={l.t.id} l={l} onOpen={() => setOpen(l)} />)}
          </Carousel>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>Data kamar sedang disiapkan. Hubungi admin untuk informasi terbaru.</p>
        )}
      </section>

      <section className="stack pub-section" aria-labelledby="properti">
        <h2 id="properti" className="pub-section-title serif">Properti kami</h2>
        <ul className="pub-props">
          {props.map((p) => (
            <li key={p.id} className="pub-prop">
              <div className="stack" style={{ gap: 4, minWidth: 0 }}>
                <span className="pub-kicker">{p.city}</span>
                <b className="pub-prop-name serif">{p.name}</b>
                <span className="small muted">
                  {p.address}
                  {p.mapsUrl && <> · <a href={p.mapsUrl} target="_blank" rel="noopener noreferrer">Peta</a></>}
                </span>
                <span className="small">
                  <span className={p.availableRooms ? 'pub-ok' : 'pub-full'}>{p.availableRooms ? `${p.availableRooms} kamar tersedia` : 'Sedang penuh'}</span>
                  <span className="muted"> · {p.roomTypes.length} tipe · {p.floors} lantai{p.contact.name ? ` · Admin ${p.contact.name}` : ''}</span>
                </span>
              </div>
              <ContactButton p={p} small />
            </li>
          ))}
        </ul>
      </section>

      <ListingDetail l={open} onClose={() => setOpen(null)} />
    </>
  );
}

export default function PublicCatalog() {
  const query = useQuery({
    queryKey: ['public', 'properties'],
    queryFn: () => api<PublicProperty[]>('/public/properties'),
    staleTime: PHOTO_REFRESH_MS,
    refetchInterval: PHOTO_REFRESH_MS,
  });

  return (
    <main className="pub">
      <header className="pub-hero">
        <img
          src={imgOutside.src}
          alt=""
          fetchPriority="high"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 35%' }}
        />
        <div className="pub-hero-veil" aria-hidden="true" />
        <nav className="pub-nav">
          <span className="pub-brand"><img src="/emblem.png" alt="" width={36} height={36} /> Antasena Tropical</span>
          <Link href="/login" className="btn sm pub-login">Masuk</Link>
        </nav>
        <div className="pub-hero-text">
          <span className="pub-kicker light">Antasena Tropical · Smart Kost</span>
          <h1 className="pub-title">Temukan kamar yang pas untuk Anda</h1>
          <p className="pub-lead">Kamar bernuansa hangat dengan lantai marmer, kamar mandi dalam, dan akses lift. Pilih tipe kamar, lalu tanyakan langsung ke admin lewat WhatsApp.</p>
          <a href="#pilihan-kamar" className="btn primary">Lihat kamar</a>
        </div>
      </header>

      <div className="pub-body">
        <QueryState query={query} empty={{ when: (d) => d.length === 0, title: 'Belum ada properti yang ditampilkan', hint: 'Silakan kembali lagi nanti.' }}>
          {(props) => <Catalog props={props} />}
        </QueryState>
      </div>

      <footer className="pub-foot small muted">© {new Date().getFullYear()} Antasena Tropical.</footer>
    </main>
  );
}
