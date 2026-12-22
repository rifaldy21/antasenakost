import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { propertyScope, type AuthUser } from '../auth/auth-user';
import type { Env } from '../config/env';
import { AppException } from '../common/http/http-exception.filter';
import { PrismaService } from '../prisma/prisma.service';
import {
  checkUpload,
  contentMatches,
  FILE_PURPOSES,
  SNIFF_BYTES,
  objectKey,
  type FilePurpose,
} from './file-rules';
import type { PresignUploadDto } from './dto/presign.dto';

const UPLOAD_TTL_S = 10 * 60; // URL unggah berlaku 10 menit
const DOWNLOAD_TTL_S = 5 * 60; // URL unduh file privat berlaku 5 menit
/** Data identitas (NFR-04): aksesnya harus lewat modul tenant agar tercatat di audit. */
const RESTRICTED_PURPOSES = new Set<string>(['ktp', 'selfie']);

/**
 * Alur unggah (S0-07):
 *  1. POST /files/presign      → metadata dibuat, klien menerima presigned POST (dengan batas ukuran & tipe).
 *  2. Klien POST langsung ke object storage (file tidak melewati server API).
 *  3. POST /files/:id/confirm  → server memeriksa objek benar-benar ada dan cocok, lalu menandai terunggah.
 *  4. GET  /files/:id/url      → URL unduh bertanda tangan, berumur pendek.
 */
@Injectable()
export class FilesService implements OnModuleInit {
  private readonly logger = new Logger(FilesService.name);
  /** Klien untuk panggilan server → storage. */
  private readonly s3: S3Client;
  /** Klien untuk menandatangani URL yang dibuka browser (alamat publik storage). */
  private readonly signer: S3Client;
  private readonly bucket: string;
  private readonly isProd: boolean;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.bucket = config.get('S3_BUCKET', { infer: true });
    this.isProd = config.get('NODE_ENV', { infer: true }) === 'production';
    const client = (endpoint: string | undefined) =>
      new S3Client({
        region: config.get('S3_REGION', { infer: true }),
        endpoint,
        forcePathStyle: config.get('S3_FORCE_PATH_STYLE', { infer: true }),
        credentials: {
          accessKeyId: config.get('S3_ACCESS_KEY', { infer: true }),
          secretAccessKey: config.get('S3_SECRET_KEY', { infer: true }),
        },
      });
    const internalEndpoint = config.get('S3_INTERNAL_ENDPOINT', {
      infer: true,
    });
    // URL untuk browser ditandatangani dengan alamat publik; panggilan server ke storage
    // (cek, baca, hapus) boleh lewat alamat internal (mis. jaringan Docker) bila diisi.
    this.signer = client(config.get('S3_ENDPOINT', { infer: true }));
    this.s3 = internalEndpoint ? client(internalEndpoint) : this.signer;
  }

  /** Development: buat bucket bila belum ada. Produksi: bucket disiapkan lewat infrastruktur (S0-04.3). */
  async onModuleInit() {
    if (this.isProd) return;
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      await this.s3
        .send(new CreateBucketCommand({ Bucket: this.bucket }))
        .catch((e: Error) =>
          this.logger.warn(`Bucket ${this.bucket} gagal dibuat: ${e.message}`),
        );
      this.logger.log(`Bucket ${this.bucket} siap`);
    }
  }

  async presignUpload(dto: PresignUploadDto, uploadedById?: string) {
    const problem = checkUpload(dto.purpose, dto.contentType, dto.size);
    if (problem) throw new AppException(422, 'FILE_REJECTED', problem);

    const id = randomUUID();
    const key = objectKey(dto.purpose, id, dto.contentType);
    const rule = FILE_PURPOSES[dto.purpose];
    await this.prisma.file.create({
      data: {
        id,
        key,
        originalName: dto.fileName,
        contentType: dto.contentType,
        size: dto.size,
        visibility: rule.visibility,
        purpose: dto.purpose,
        uploadedById,
      },
    });

    const post = await createPresignedPost(this.signer, {
      Bucket: this.bucket,
      Key: key,
      Expires: UPLOAD_TTL_S,
      Fields: { 'Content-Type': dto.contentType },
      Conditions: [
        ['content-length-range', 1, rule.maxBytes],
        ['eq', '$Content-Type', dto.contentType],
      ],
    });
    return {
      fileId: id,
      url: post.url,
      fields: post.fields,
      expiresAt: new Date(Date.now() + UPLOAD_TTL_S * 1000).toISOString(),
    };
  }

  async confirm(id: string) {
    const file = await this.prisma.file.findUnique({ where: { id } });
    if (!file)
      throw new AppException(404, 'NOT_FOUND', 'File tidak ditemukan.');
    if (file.uploadedAt) return file;
    const head = await this.s3
      .send(new HeadObjectCommand({ Bucket: this.bucket, Key: file.key }))
      .catch(() => null);
    if (!head)
      throw new AppException(
        409,
        'FILE_NOT_UPLOADED',
        'File belum terunggah ke penyimpanan.',
      );
    if (head.ContentType !== file.contentType)
      throw new AppException(
        422,
        'FILE_REJECTED',
        'Tipe file tidak sesuai dengan yang diajukan.',
      );
    // Isi file harus benar-benar gambar/PDF/video sesuai tipe (bukan exe/html yang diganti nama).
    const sniff = await this.readHead(file.key);
    if (!sniff || !contentMatches(file.contentType, sniff)) {
      await this.s3
        .send(new DeleteObjectCommand({ Bucket: this.bucket, Key: file.key }))
        .catch((e: unknown) =>
          this.logger.warn(
            `Gagal menghapus file ditolak ${file.key}: ${String(e)}`,
          ),
        );
      this.logger.warn(
        `Unggahan ditolak: isi ${file.key} bukan ${file.contentType}`,
      );
      throw new AppException(
        422,
        'FILE_REJECTED',
        'Isi file tidak sesuai dengan jenisnya. Unggah foto (JPG/PNG/WEBP/HEIC), PDF, atau video asli.',
      );
    }
    return this.prisma.file.update({
      where: { id },
      data: { uploadedAt: new Date(), size: head.ContentLength ?? file.size },
    });
  }

  /** Byte awal objek untuk pemeriksaan magic bytes. Null bila storage tidak menjawab. */
  private async readHead(key: string): Promise<Uint8Array | null> {
    try {
      const res = await this.s3.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Range: `bytes=0-${SNIFF_BYTES - 1}`,
        }),
      );
      return res.Body ? await res.Body.transformToByteArray() : null;
    } catch {
      return null;
    }
  }

  /**
   * URL bertanda tangan untuk foto yang boleh tampil ke publik (katalog /kost).
   * Hanya file dengan `purpose` yang diizinkan dan sudah terunggah; sisanya diabaikan diam-diam,
   * sehingga id file lain (KTP, bukti bayar, dll.) tidak pernah menghasilkan URL.
   * @returns peta id → URL, berlaku DOWNLOAD_TTL_S detik.
   */
  async publicPhotoUrls(
    ids: string[],
    purposes: readonly string[] = ['room_photo', 'property_photo'],
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    const files = await this.prisma.file.findMany({
      where: {
        id: { in: unique },
        purpose: { in: [...purposes] },
        uploadedAt: { not: null },
      },
      select: { id: true, key: true },
    });
    const signed = await Promise.all(
      files.map(
        async (f) =>
          [
            f.id,
            await getSignedUrl(
              this.signer,
              new GetObjectCommand({ Bucket: this.bucket, Key: f.key }),
              { expiresIn: DOWNLOAD_TTL_S },
            ),
          ] as const,
      ),
    );
    return new Map(signed);
  }

  /**
   * @param requester diisi oleh endpoint umum GET /files/:id/url. Foto KTP/selfie hanya boleh
   *   dibuka pengunggahnya di sini; selebihnya lewat GET /tenants/:id/documents/:kind yang dicatat di audit.
   *   File PRIVATE lain hanya untuk pengunggahnya, peran global, atau staff properti pemilik data (S8-07).
   *   Endpoint modul (tagihan, kontrak, tiket) memanggil tanpa requester karena sudah memeriksa cakupan.
   */
  async downloadUrl(id: string, requester?: AuthUser) {
    const file = await this.prisma.file.findUnique({ where: { id } });
    if (!file?.uploadedAt)
      throw new AppException(404, 'NOT_FOUND', 'File tidak ditemukan.');
    if (
      requester &&
      file.visibility === 'PRIVATE' &&
      !requester.isGlobal &&
      file.uploadedById !== requester.id &&
      !RESTRICTED_PURPOSES.has(file.purpose)
    ) {
      const scope = propertyScope(requester) ?? [];
      const owners = await this.ownerProperties(file.id, file.purpose);
      // 404, bukan 403: jangan bocorkan keberadaan file milik properti lain (IDOR).
      if (!owners.some((p) => scope.includes(p)))
        throw new AppException(404, 'NOT_FOUND', 'File tidak ditemukan.');
    }
    if (
      requester &&
      RESTRICTED_PURPOSES.has(file.purpose) &&
      file.uploadedById !== requester.id
    )
      throw new AppException(
        403,
        'FILE_RESTRICTED',
        'Foto identitas tenant hanya bisa dibuka dari halaman tenant.',
      );
    const url = await getSignedUrl(
      this.signer,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: file.key,
        ResponseContentDisposition: `inline; filename="${encodeURIComponent(file.originalName)}"`,
      }),
      { expiresIn: DOWNLOAD_TTL_S },
    );
    return {
      url,
      expiresAt: new Date(Date.now() + DOWNLOAD_TTL_S * 1000).toISOString(),
    };
  }

  /**
   * Isi file (untuk disematkan di PDF, mis. foto berita acara). Null bila file tidak ada,
   * bukan tipe yang diminta, terlalu besar, atau storage tidak menjawab dalam `timeoutMs`.
   */
  async readObject(
    id: string,
    opts: { types?: string[]; maxBytes?: number; timeoutMs?: number } = {},
  ): Promise<{ contentType: string; bytes: Buffer } | null> {
    const file = await this.prisma.file.findUnique({ where: { id } });
    if (!file?.uploadedAt) return null;
    if (opts.types && !opts.types.includes(file.contentType)) return null;
    if (file.size > (opts.maxBytes ?? 5 * 1024 * 1024)) return null;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), opts.timeoutMs ?? 3000);
    try {
      const res = await this.s3.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: file.key }),
        { abortSignal: abort.signal },
      );
      if (!res.Body) return null;
      const bytes = Buffer.from(await res.Body.transformToByteArray());
      return { contentType: file.contentType, bytes };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Properti pemilik data yang melampirkan file PRIVATE (untuk pemeriksaan cakupan). */
  private async ownerProperties(
    id: string,
    purpose: string,
  ): Promise<string[]> {
    const room = { select: { propertyId: true } } as const;
    switch (purpose) {
      case 'payment_proof': {
        const [payments, bookings] = await Promise.all([
          this.prisma.payment.findMany({
            where: { proofFileId: id },
            select: { invoice: { select: { contract: { select: { room } } } } },
          }),
          this.prisma.contract.findMany({
            where: { bookingFeeProofId: id },
            select: { room },
          }),
        ]);
        return [
          ...payments.map((p) => p.invoice.contract.room.propertyId),
          ...bookings.map((c) => c.room.propertyId),
        ];
      }
      case 'contract_signed':
        return (
          await this.prisma.contract.findMany({
            where: { signedFileId: id },
            select: { room },
          })
        ).map((c) => c.room.propertyId);
      case 'approval_attachment':
        return (
          await this.prisma.approvalRequest.findMany({
            where: { attachmentIds: { has: id } },
            select: { propertyId: true },
          })
        ).map((a) => a.propertyId);
      case 'ticket_attachment':
        return (
          await this.prisma.ticket.findMany({
            where: { photoIds: { has: id } },
            select: { propertyId: true },
          })
        ).map((t) => t.propertyId);
      default:
        return [];
    }
  }

  /**
   * Pastikan file yang dilampirkan ke entitas sudah terunggah dan peruntukannya sesuai
   * (mis. foto properti tidak bisa memakai file KTP).
   */
  async assertAttachable(ids: string[], purpose: FilePurpose) {
    if (!ids.length) return;
    const files = await this.prisma.file.findMany({
      where: { id: { in: ids } },
    });
    const bad = ids.filter((id) => {
      const f = files.find((x) => x.id === id);
      return !f?.uploadedAt || f.purpose !== purpose;
    });
    if (bad.length)
      throw new AppException(
        422,
        'FILE_INVALID',
        'Ada file yang belum selesai diunggah atau tidak sesuai peruntukannya.',
        { fileIds: bad },
      );
  }
}
