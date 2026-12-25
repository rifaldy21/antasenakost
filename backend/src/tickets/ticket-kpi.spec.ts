import { buildAuthUser } from '../auth/auth-user';
import { seesAllTickets, visibleTicketsWhere } from './ticket-access';
import { monthRange, ticketKpi, type KpiTicket } from './ticket-rules';

const props = [
  { id: 'p-bgr', code: 'BGR', name: 'Bogor' },
  { id: 'p-cld', code: 'CLD', name: 'Ciledug' },
];
const teknisi = buildAuthUser(
  { id: 'tek', name: 'Andi', email: 'a@x.id', role: 'STAFF' },
  props,
  [{ propertyId: 'p-cld', permissions: ['ticket.handle'] }],
);
const admin = buildAuthUser(
  { id: 'adm', name: 'Lia', email: 'l@x.id', role: 'STAFF' },
  props,
  [{ propertyId: 'p-cld', permissions: ['ticket.handle', 'ticket.assign'] }],
);

describe('akses keluhan teknisi', () => {
  it('teknisi hanya melihat keluhan yang ditugaskan kepadanya', () => {
    expect(seesAllTickets(teknisi, 'p-cld')).toBe(false);
    expect(visibleTicketsWhere(teknisi)).toEqual({
      AND: [
        { propertyId: { in: ['p-cld'] } },
        { OR: [{ propertyId: { in: [] } }, { assigneeId: 'tek' }] },
      ],
    });
  });

  it('pemilik ticket.assign melihat semua keluhan di propertinya', () => {
    expect(seesAllTickets(admin, 'p-cld')).toBe(true);
    expect(visibleTicketsWhere(admin)).toEqual({
      AND: [
        { propertyId: { in: ['p-cld'] } },
        { OR: [{ propertyId: { in: ['p-cld'] } }, { assigneeId: 'adm' }] },
      ],
    });
  });
});

describe('KPI penyelesaian tugas', () => {
  const range = monthRange('2026-12');
  const andi = { id: 'a', name: 'Andi' };
  const dedi = { id: 'd', name: 'Dedi' };
  const t = (
    assignee: KpiTicket['assignee'],
    created: string,
    resolved: string | null,
    o: Partial<KpiTicket> = {},
  ): KpiTicket => ({
    assignee,
    status: resolved ? 'RESOLVED' : 'IN_PROGRESS',
    createdAt: new Date(created),
    slaDueAt: new Date(new Date(created).getTime() + 24 * 3_600_000),
    resolvedAt: resolved ? new Date(resolved) : null,
    rating: null,
    ...o,
  });

  it('rentang bulan memakai WIB', () => {
    expect(range.from.toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(monthRange('2026-12').to.toISOString()).toBe(
      '2026-12-31T17:00:00.000Z',
    );
  });

  it('menghitung selesai, terbuka, rata-rata jam, tepat SLA, dan rating', () => {
    const now = new Date('2026-12-25T00:00:00Z');
    const { rows, total } = ticketKpi(
      [
        // selesai 10 jam (tepat SLA), rating 5
        t(andi, '2026-12-10T00:00:00Z', '2026-12-10T10:00:00Z', {
          status: 'CLOSED',
          rating: 5,
        }),
        // selesai 30 jam (lewat SLA 24 jam)
        t(andi, '2026-12-11T00:00:00Z', '2026-12-12T06:00:00Z'),
        // masih aktif, SLA lewat
        t(andi, '2026-12-20T00:00:00Z', null),
        // selesai bulan lalu: tidak dihitung di Desember
        t(dedi, '2026-11-01T00:00:00Z', '2026-11-02T00:00:00Z'),
      ],
      range,
      now,
    );
    expect(rows[0]).toEqual({
      assignee: andi,
      assigned: 3,
      resolved: 2,
      open: 1,
      overdue: 1,
      completionPct: 66.7,
      avgResolveHours: 20,
      onTimePct: 50,
      rating: 5,
      ratingCount: 1,
    });
    expect(rows[1]).toMatchObject({ assignee: dedi, assigned: 0, resolved: 0 });
    expect(total).toMatchObject({ assigned: 3, resolved: 2, open: 1 });
    expect(total).not.toHaveProperty('assignee');
  });
});
