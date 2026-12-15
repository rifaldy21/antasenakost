import imgEksterior from '@/assets/img-kost/01_eksterior_kost.png';
import imgKamar from '@/assets/img-kost/02_interior_kamar.png';
import imgLorong from '@/assets/img-kost/03_lorong_kost.png';
import imgParkir from '@/assets/img-kost/04_parkiran_kost.png';

/** Foto contoh mockup. Di sistem nyata foto kamar diunggah ke penyimpanan file dan diakses lewat tautan sementara. */
const SAMPLE: Record<string, string> = {
  kamar: imgKamar.src,
  lorong: imgLorong.src,
  eksterior: imgEksterior.src,
  parkir: imgParkir.src,
};

/** Kunci foto contoh → URL. Foto yang baru "diunggah" di mockup sudah berupa URL (blob:). */
export const photoSrc = (key: string) => SAMPLE[key] ?? key;
