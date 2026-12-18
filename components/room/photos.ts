import { getImageProps, type StaticImageData } from 'next/image';
import imgKamar from '@/assets/img-kost/Antasena_KT 1 - Superior.png';
import imgLorong from '@/assets/img-kost/Antasena_Lorong.png';
import imgEksterior from '@/assets/img-kost/Antasena_Outside.png';
import imgLift from '@/assets/img-kost/Antasena_Lift Area.png';

/**
 * URL versi kecil (lewat optimizer Next) — file asli bisa sampai beberapa MB.
 * `src` dari getImageProps adalah varian 2×, jadi lebar diminta setengahnya agar hasilnya ≈ `width`.
 */
export const optimized = (img: StaticImageData, width = 1200, quality = 72) =>
  getImageProps({ src: img, alt: '', width: Math.round(width / 2), quality }).props.src;

/** Foto contoh mockup. Di sistem nyata foto kamar diunggah ke penyimpanan file dan diakses lewat tautan sementara. */
const SAMPLE: Record<string, StaticImageData> = {
  kamar: imgKamar,
  lorong: imgLorong,
  eksterior: imgEksterior,
  parkir: imgLift, // kunci lama dipertahankan; belum ada foto parkiran baru
};

/** Kunci foto contoh → URL. Foto yang baru "diunggah" di mockup sudah berupa URL (blob:). */
export const photoSrc = (key: string) => (SAMPLE[key] ? optimized(SAMPLE[key]) : key);
