import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Pilihan Kamar Kost',
  description: 'Lihat properti, tipe kamar, dan ketersediaan kamar di Antasena Tropical. Hubungi admin lewat WhatsApp.',
};

export default function PublicLayout({ children }: { children: ReactNode }) {
  return children;
}
