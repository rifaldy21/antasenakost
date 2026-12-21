'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { properties, type Property, type RoomType } from '@/lib/data';
import { useRoomStore } from '@/lib/room-store';
import Modal from '@/components/Modal';
import { Gallery } from '@/components/room/Gallery';
import { FacilityList, sortFacilities } from '@/components/room/facilities';
import { photoSrc } from '@/components/room/photos';
import imgOutside from '@/assets/img-kost/Antasena_Outside.png';

/**
 * Halaman publik /kost: katalog kamar untuk calon penghuni, sengaja tanpa harga.
 * Mockup: data dari lib/data (sistem nyata: GET /public/properties).
 */
interface PublicRoom { number: string; floor: number; area: number; available: boolean }
interface PublicType { id: string; name: string; area: { min: number; max: number } | null; facilities: string[]; floors: number[]; total: number; available: number; rooms: PublicRoom[]; photos: string[] }
interface PublicProperty { p: Property; whatsapp: string; admin: string; photos: string[]; availableRooms: number; types: PublicType[] }
interface Listing { pp: PublicProperty; t: PublicType; photos: string[] }

/** Nomor WhatsApp admin contoh (bukan nomor sungguhan). */
const CONTACT: Record<string, string> = { BGR: '6280000000001', CLD: '6280000000002' };
const PROPERTY_PHOTOS = ['eksterior', 'lorong', 'parkir'];
const waLink = (number: string, text: string) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
const areaText = (a: PublicType['area']) => (!a ? '—' : a.min === a.max ? `${a.min} m²` : `${a.min}–${a.max} m²`);
const floorText = (f: number[]) => (f.length === 1 ? `${f[0]}` : `${Math.min(...f)}–${Math.max(...f)}`);
const shortCity = (city: string) => city.split(',')[0];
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

function ContactButton({ pp, type, small }: { pp: PublicProperty; type?: string; small?: boolean }) {
  const text = `Halo Admin ${pp.p.name}, saya ingin menanyakan ketersediaan kamar${type ? ` tipe ${type}` : ''}.`;
  return (
    <a className={'btn primary pub-wa' + (small ? ' sm' : '')} href={waLink(pp.whatsapp, text)} target="_blank" rel="noopener noreferrer" aria-label={`Hubungi admin ${pp.p.name} lewat WhatsApp${type ? ` tentang tipe ${type}` : ''}`}>
      <WaIcon /> Hubungi Kami
    </a>
  );
}

function Availability({ t }: { t: PublicType }) {
  if (!t.available) return <span className="pub-left none">Sedang penuh</span>;
  return <span className="pub-left">{t.available === 1 ? 'Sisa 1 kamar' : `Sisa ${t.available} kamar`}</span>;
}

function ListingCard({ l, onOpen }: { l: Listing; onOpen: () => void }) {
  const { pp, t } = l;
  return (
    <li className="pub-card">
      <button type="button" className="pub-card-btn" onClick={onOpen} aria-label={`Lihat detail ${pp.p.name} tipe ${t.name}`}>
        <div className="pub-card-photo">
          {l.photos[0] ? <img src={photoSrc(l.photos[0])} alt="" loading="lazy" className="pub-card-img" /> : <div className="gallery-empty"><span>Belum ada foto</span></div>}
          <img src="/emblem.png" alt="" width={20} height={20} className="pub-card-mark" />
          {l.photos.length > 0 && <span className="pub-card-count" aria-hidden="true">{l.photos.length} foto</span>}
        </div>
        <div className="pub-card-body">
          <div className="pub-card-meta"><span className="pub-tag">{t.name}</span><Availability t={t} /></div>
          <span className="pub-card-title">{pp.p.name} Tipe {t.name}</span>
          <b className="pub-card-loc">{shortCity(pp.p.city)}</b>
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

function Carousel({ children, label }: { children: ReactNode; label: string }) {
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

function ListingDetail({ l, onClose }: { l: Listing; onClose: () => void }) {
  const { pp, t } = l;
  return (
    <Modal open wide onClose={onClose} title={`${pp.p.name} Tipe ${t.name}`} footer={<><button type="button" className="btn" onClick={onClose}>Tutup</button><ContactButton pp={pp} type={t.name} /></>}>
      <div className="room-preview">
        <div className="stack" style={{ gap: 6 }}>
          <Gallery photos={l.photos} alt={`${pp.p.name} tipe ${t.name}`} />
          <span className="small muted">{[t.photos.length && `${t.photos.length} foto kamar ${t.name}`, pp.photos.length && `${pp.photos.length} foto ${pp.p.name}`].filter(Boolean).join(' · ')}</span>
        </div>
        <div className="stack" style={{ gap: 14 }}>
          <div className="stack" style={{ gap: 4 }}>
            <div className="room-preview-kicker">{t.name} · {shortCity(pp.p.city)}</div>
            <h3 className="room-preview-title">{pp.p.name}</h3>
            <p className="small muted" style={{ margin: 0 }}>{pp.p.address}, {pp.p.city}</p>
            <div><Availability t={t} /></div>
          </div>
          <div className="room-specs">
            <div><span>Luas kamar</span><b>{areaText(t.area)}</b></div>
            <div><span>Lantai</span><b>{floorText(t.floors)}</b></div>
            <div><span>Kamar tersedia</span><b>{t.available} dari {t.total}</b></div>
          </div>
          <div className="stack" style={{ gap: 8 }}><h4 className="room-preview-sub">Fasilitas kamar</h4><FacilityList items={t.facilities} /></div>
          <div className="stack" style={{ gap: 8 }}><h4 className="room-preview-sub">Fasilitas bersama</h4><FacilityList items={pp.p.facilities} /></div>
          <div className="stack" style={{ gap: 8 }}>
            <h4 className="room-preview-sub">Daftar kamar</h4>
            <ul className="pub-room-grid">
              {t.rooms.map((r) => (
                <li key={r.number} className={r.available ? 'ok' : ''} title={`Kamar ${r.number} · lantai ${r.floor} · ${r.area} m²`}><b>{r.number}</b><span>{r.available ? 'Tersedia' : 'Terisi'}</span></li>
              ))}
            </ul>
          </div>
          <span className="small muted">Admin {pp.p.name}: {pp.admin}</span>
        </div>
      </div>
    </Modal>
  );
}

export default function PublicCatalog() {
  const { rooms, types } = useRoomStore();
  const props = useMemo<PublicProperty[]>(() => properties.map((p) => {
    const own = rooms.filter((r) => r.propertyId === p.id);
    const typeList = types.filter((t: RoomType) => t.propertyId === p.id).map((t): PublicType => {
      const rs = own.filter((r) => r.typeId === t.id).sort((a, b) => a.floor - b.floor || a.no.localeCompare(b.no));
      const areas = rs.map((r) => r.area);
      return {
        id: t.id, name: t.name, area: rs.length ? { min: Math.min(...areas), max: Math.max(...areas) } : null,
        facilities: [...new Set(rs.flatMap((r) => r.facilities))], floors: [...new Set(rs.map((r) => r.floor))],
        total: rs.length, available: rs.filter((r) => r.status === 'Available').length,
        rooms: rs.map((r) => ({ number: r.no, floor: r.floor, area: r.area, available: r.status === 'Available' })),
        photos: [...new Set(rs.flatMap((r) => r.photos))].filter((x) => x === 'kamar' || !PROPERTY_PHOTOS.includes(x)),
      };
    }).filter((t) => t.total > 0);
    return { p, whatsapp: CONTACT[p.id] ?? '6280000000000', admin: p.pic, photos: PROPERTY_PHOTOS, availableRooms: own.filter((r) => r.status === 'Available').length, types: typeList };
  }), [rooms, types]);
  const listings = useMemo<Listing[]>(() => props.flatMap((pp) => pp.types.map((t) => ({ pp, t, photos: [...t.photos, ...pp.photos] }))), [props]);
  const [filter, setFilter] = useState('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const open = listings.find((l) => l.t.id === openId);
  const shown = (filter === 'all' ? listings : listings.filter((l) => l.pp.p.id === filter)).sort((a, b) => Number(b.t.available > 0) - Number(a.t.available > 0));

  return (
    <main className="pub">
      <header className="pub-hero">
        <img src={imgOutside.src} alt="" fetchPriority="high" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 35%' }} />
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
        <section className="stack pub-section" aria-labelledby="pilihan-kamar">
          <div className="pub-section-head">
            <div>
              <h2 id="pilihan-kamar" className="pub-section-title serif">Pilihan kamar</h2>
              <p className="small muted" style={{ margin: 0 }}>Klik kartu untuk melihat foto lengkap dan fasilitas.</p>
            </div>
            <div className="pub-filter" role="group" aria-label="Pilih properti">
              <button type="button" className={filter === 'all' ? 'on' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Semua</button>
              {props.map((pp) => <button key={pp.p.id} type="button" className={filter === pp.p.id ? 'on' : ''} aria-pressed={filter === pp.p.id} onClick={() => setFilter(pp.p.id)}>{shortName(pp.p.name)}</button>)}
            </div>
          </div>
          <Carousel label="Pilihan kamar">{shown.map((l) => <ListingCard key={l.t.id} l={l} onOpen={() => setOpenId(l.t.id)} />)}</Carousel>
        </section>

        <section className="stack pub-section" aria-labelledby="properti">
          <h2 id="properti" className="pub-section-title serif">Properti kami</h2>
          <ul className="pub-props">
            {props.map((pp) => (
              <li key={pp.p.id} className="pub-prop">
                <div className="stack" style={{ gap: 4, minWidth: 0 }}>
                  <span className="pub-kicker">{pp.p.city}</span>
                  <b className="pub-prop-name serif">{pp.p.name}</b>
                  <span className="small muted">{pp.p.address}</span>
                  <span className="small">
                    <span className={pp.availableRooms ? 'pub-ok' : 'pub-full'}>{pp.availableRooms ? `${pp.availableRooms} kamar tersedia` : 'Sedang penuh'}</span>
                    <span className="muted"> · {pp.types.length} tipe · {pp.p.floors} lantai · Admin {pp.admin}</span>
                  </span>
                </div>
                <ContactButton pp={pp} small />
              </li>
            ))}
          </ul>
        </section>
      </div>
      {open && <ListingDetail l={open} onClose={() => setOpenId(null)} />}
      <footer className="pub-foot small muted">© {new Date().getFullYear()} Antasena Tropical · mockup.</footer>
    </main>
  );
}
