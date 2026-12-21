import { Injectable } from '@nestjs/common';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  summarizeRoomTypes,
  toWhatsAppNumber,
  typePhotoIds,
} from './public-rules';

@Injectable()
export class PublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  /**
   * Katalog untuk calon penghuni: properti aktif, tipe & kamar beserta ketersediaannya,
   * foto yang diunggah pengelola, dan WhatsApp admin properti.
   * Sengaja tanpa harga, data penghuni, maupun nomor meter.
   */
  async catalog() {
    const rows = await this.prisma.property.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        city: true,
        address: true,
        mapsUrl: true,
        phone: true,
        floors: true,
        facilities: true,
        photoIds: true,
        pic: { select: { name: true, phone: true } },
        roomTypes: {
          select: { id: true, name: true },
          orderBy: { defaultMonthly: 'asc' },
        },
        rooms: {
          select: {
            number: true,
            floor: true,
            area: true,
            status: true,
            facilities: true,
            roomTypeId: true,
            photoIds: true,
          },
        },
      },
    });

    // Foto per tipe hanya dari kamar bertipe itu di properti itu; foto properti terpisah.
    const typePhotos = new Map(
      rows.flatMap((p) =>
        p.roomTypes.map((t) => [t.id, typePhotoIds(p.rooms, t.id)] as const),
      ),
    );
    const urls = await this.files.publicPhotoUrls([
      ...rows.flatMap((p) => p.photoIds),
      ...[...typePhotos.values()].flat(),
    ]);
    const toUrls = (ids: string[]) =>
      ids.map((id) => urls.get(id)).filter((u): u is string => !!u);

    return rows.map(({ phone, pic, roomTypes, rooms, photoIds, ...p }) => {
      const types = summarizeRoomTypes(roomTypes, rooms).map((t) => ({
        ...t,
        photos: toUrls(typePhotos.get(t.id) ?? []),
      }));
      return {
        ...p,
        photos: toUrls(photoIds),
        // Nomor WhatsApp pengelola di properti; bila kosong, nomor PIC.
        contact: {
          name: pic?.name ?? null,
          whatsapp: toWhatsAppNumber(phone) ?? toWhatsAppNumber(pic?.phone),
        },
        totalRooms: types.reduce((n, t) => n + t.total, 0),
        availableRooms: types.reduce((n, t) => n + t.available, 0),
        roomTypes: types,
      };
    });
  }
}
