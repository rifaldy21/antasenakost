/**
 * Impor data migrasi go-live (S6-08.2): properti, kamar, tenant, kontrak berjalan, dan saldo tunggakan
 * dari template CSV di docs/migrasi/.
 *
 *   npm run data:import -- --dir ../docs/migrasi/contoh            (dry-run: hanya validasi)
 *   npm run data:import -- --dir <folder> --commit                 (tulis ke database)
 *
 * Semua baris divalidasi dulu; bila ada satu error, tidak ada yang ditulis. Impor berjalan dalam satu
 * transaksi dan tercatat di audit log.
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  addDays,
  CATCH_UP_DAYS,
  cycles,
  invoiceNumber,
  issueDateOf,
  periodOf,
  rentLine,
  unpaidStatus,
} from '../src/billing/billing-rules';
import { PiiCipher } from '../src/common/crypto/pii';
import { jakartaDate } from '../src/common/time/jakarta';
import { contractNumber } from '../src/contracts/contract-rules';
import {
  parseCsv,
  planImport,
  planSummary,
  type Existing,
  type ImportInput,
} from '../src/migration/import-rules';

const FILES = ['properti', 'kamar', 'tenant', 'kontrak', 'tunggakan'] as const;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

function args() {
  const a = process.argv.slice(2);
  const i = a.indexOf('--dir');
  if (i === -1 || !a[i + 1]) {
    console.error(
      'Pakai: npm run data:import -- --dir <folder CSV> [--commit]',
    );
    process.exit(2);
  }
  return { dir: resolve(a[i + 1]), commit: a.includes('--commit') };
}

async function main() {
  const { dir, commit } = args();
  const prisma = new PrismaClient();
  const pii = new PiiCipher(
    process.env.PII_ENCRYPTION_KEY!,
    process.env.PII_HASH_KEY!,
  );
  const today = jakartaDate();
  try {
    const input: ImportInput = {};
    for (const f of FILES) {
      const path = join(dir, `${f}.csv`);
      if (existsSync(path)) input[f] = parseCsv(readFileSync(path, 'utf-8'));
    }
    if (!Object.keys(input).length)
      throw new Error(`Tidak ada file CSV template di ${dir}.`);

    // Data yang sudah ada di sistem.
    const [props, rooms, phones] = await Promise.all([
      prisma.property.findMany({ select: { code: true } }),
      prisma.room.findMany({
        select: {
          number: true,
          status: true,
          property: { select: { code: true } },
        },
      }),
      prisma.tenant.findMany({ select: { phone: true } }),
    ]);
    const niksInFile = (input.tenant ?? []).map((r) =>
      (r.nik ?? '').replace(/\D/g, ''),
    );
    const taken = await prisma.tenant.findMany({
      where: {
        nikHash: {
          in: niksInFile
            .filter((n) => n.length === 16)
            .map((n) => pii.blindIndex(n)),
        },
      },
      select: { nikHash: true },
    });
    const takenHash = new Set(taken.map((t) => t.nikHash));
    const existing: Existing = {
      properties: new Set(props.map((p) => p.code)),
      rooms: new Set(rooms.map((r) => `${r.property.code}-${r.number}`)),
      occupiedRooms: new Set(
        rooms
          .filter((r) => r.status === 'OCCUPIED' || r.status === 'RESERVED')
          .map((r) => `${r.property.code}-${r.number}`),
      ),
      niks: new Set(
        niksInFile.filter(
          (n) => n.length === 16 && takenHash.has(pii.blindIndex(n)),
        ),
      ),
      phones: new Set(phones.map((p) => p.phone)),
    };

    const plan = planImport(input, existing, today);
    console.log(`Folder: ${dir}`);
    console.log('Ringkasan:', planSummary(plan));
    if (plan.errors.length) {
      console.error(
        `\n${plan.errors.length} error — tidak ada data yang ditulis:`,
      );
      for (const e of plan.errors)
        console.error(`  ${e.file} baris ${e.line}: ${e.message}`);
      process.exitCode = 1;
      return;
    }
    if (!commit) {
      console.log(
        '\nValidasi lolos. Jalankan lagi dengan --commit untuk menulis ke database.',
      );
      return;
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const propId = new Map<string, string>();
        for (const p of await tx.property.findMany({
          include: { setting: true },
        }))
          propId.set(p.code, p.id);
        for (const p of plan.properties) {
          const row = await tx.property.create({
            data: {
              code: p.code,
              name: p.name,
              city: p.city,
              address: p.address,
              floors: p.floors,
              roomCapacity: p.capacity,
              setting: {
                create: {
                  monthlyTarget: p.target,
                  bankName: p.bankName,
                  accountNo: p.accountNo,
                  accountName: p.accountName,
                },
              },
            },
          });
          propId.set(p.code, row.id);
        }

        const roomId = new Map<string, string>();
        for (const r of await tx.room.findMany({ include: { property: true } }))
          roomId.set(`${r.property.code}-${r.number}`, r.id);
        const typeId = new Map<string, string>();
        for (const r of plan.rooms) {
          const propertyId = propId.get(r.property)!;
          const tKey = `${r.property}|${r.type}`;
          if (!typeId.has(tKey)) {
            const t =
              (await tx.roomType.findUnique({
                where: { propertyId_name: { propertyId, name: r.type } },
              })) ??
              (await tx.roomType.create({
                data: {
                  propertyId,
                  name: r.type,
                  defaultArea: r.area,
                  defaultMonthly: r.monthly,
                  defaultDaily: r.daily,
                },
              }));
            typeId.set(tKey, t.id);
          }
          const room = await tx.room.create({
            data: {
              propertyId,
              roomTypeId: typeId.get(tKey)!,
              number: r.number,
              floor: r.floor,
              area: r.area,
              monthlyPrice: r.monthly,
              dailyPrice: r.daily,
              facilities: r.facilities,
              meterType: r.meterType,
              status: r.status,
            },
          });
          roomId.set(`${r.property}-${r.number}`, room.id);
        }

        const tenantId = new Map<string, string>();
        for (const t of plan.tenants) {
          const row = await tx.tenant.create({
            data: {
              fullName: t.name,
              nikEncrypted: pii.encrypt(t.nik),
              nikHash: pii.blindIndex(t.nik),
              nikLast4: t.nik.slice(-4),
              phone: t.phone,
              emergencyName: t.emergencyName,
              emergencyPhone: t.emergencyPhone,
              propertyId: propId.get(t.property)!,
              status: 'RESERVED',
            },
          });
          tenantId.set(t.nik, row.id);
        }

        const settings = new Map(
          (await tx.propertySetting.findMany()).map((s) => [s.propertyId, s]),
        );
        let blocked = 0;
        const contractId = new Map<string, string>();
        for (const c of plan.contracts) {
          const propertyId = propId.get(c.property)!;
          const setting = settings.get(propertyId)!;
          const rid = roomId.get(`${c.property}-${c.room}`)!;
          let seq = 1;
          while (
            await tx.contract.findUnique({
              where: {
                number: contractNumber(c.property, c.startDate, c.room, seq),
              },
            })
          )
            seq++;
          const row = await tx.contract.create({
            data: {
              number: contractNumber(c.property, c.startDate, c.room, seq),
              tenantId: tenantId.get(c.nik)!,
              roomId: rid,
              startDate: day(c.startDate),
              endDate: day(c.endDate),
              months: c.months,
              monthlyRent: c.rent,
              deposit: c.deposit,
              dueDay: c.dueDay,
              lateFeePerDay: c.lateFeePerDay ?? setting.lateFeePerDay,
              status: 'RUNNING',
              signedAt: day(c.startDate),
            },
          });
          contractId.set(`${c.nik}|${c.property}-${c.room}`, row.id);
          await tx.room.update({
            where: { id: rid },
            data: { status: 'OCCUPIED' },
          });
          await tx.tenant.update({
            where: { id: row.tenantId },
            data: { status: 'ACTIVE' },
          });

          // Job harian menerbitkan siklus yang jatuh temponya ≤ 7 hari lalu (CATCH_UP_DAYS). Siklus itu
          // yang tidak ada di tunggakan.csv dianggap sudah dibayar sebelum sistem: dibuat sebagai invoice
          // Cancelled agar tidak ditagih lagi. Siklus yang lebih lama tidak pernah diterbitkan job.
          const owed = new Set(
            plan.arrears
              .filter(
                (a) =>
                  a.nik === c.nik &&
                  a.property === c.property &&
                  a.room === c.room,
              )
              .map((a) => periodOf(a.period + '-01')),
          );
          for (const k of cycles({
            startDate: c.startDate,
            months: c.months,
            dueDay: c.dueDay,
          })) {
            if (
              k.index === 0 ||
              k.dueDate > today ||
              addDays(k.dueDate, CATCH_UP_DAYS) < today ||
              owed.has(k.period)
            )
              continue;
            await tx.invoice.create({
              data: {
                number: invoiceNumber(c.property, k.period, c.room, seq),
                contractId: row.id,
                period: k.period,
                issueDate: day(issueDateOf(k.dueDate, setting.invoiceLeadDays)),
                dueDate: day(k.dueDate),
                total: c.rent,
                status: 'CANCELLED',
                cancelledReason:
                  'Migrasi data: sudah dibayar sebelum sistem digunakan',
                lines: { create: [rentLine(k, c.rent)] },
              },
            });
            blocked++;
          }
        }

        for (const a of plan.arrears) {
          const cid = contractId.get(`${a.nik}|${a.property}-${a.room}`)!;
          const period = periodOf(a.period + '-01');
          await tx.invoice.create({
            data: {
              number: invoiceNumber(a.property, period, a.room) + '-MIG',
              contractId: cid,
              period,
              issueDate: day(a.dueDate < today ? a.dueDate : today),
              dueDate: day(a.dueDate),
              total: a.amount,
              status: unpaidStatus(a.dueDate, today),
              lines: {
                create: [
                  {
                    type: 'OTHER',
                    description: `Saldo tunggakan sebelum sistem${a.note ? ` — ${a.note}` : ''}`,
                    amount: a.amount,
                  },
                ],
              },
            },
          });
        }

        const summary = {
          ...planSummary(plan),
          invoiceLunasSebelumSistem: blocked,
        };
        await tx.auditLog.create({
          data: {
            actorLabel: 'Sistem (impor migrasi)',
            action: 'Impor data migrasi',
            entity: 'Migration',
            summary: Object.entries(summary)
              .map(([k, v]) => `${k} ${v}`)
              .join(' · '),
            after: summary,
          },
        });
        return summary;
      },
      { timeout: 120_000 },
    );
    console.log('\nImpor selesai:', result);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
