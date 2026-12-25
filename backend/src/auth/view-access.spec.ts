import { buildAuthUser } from './auth-user';
import { canView, type ViewArea } from './view-access';

const props = [
  { id: 'p-bgr', code: 'BGR', name: 'Bogor' },
  { id: 'p-cld', code: 'CLD', name: 'Ciledug' },
];
const AREAS: ViewArea[] = [
  'rooms',
  'tenants',
  'contracts',
  'billing',
  'inspections',
  'tickets',
  'reports',
];
const visible = (u: ReturnType<typeof buildAuthUser>) =>
  AREAS.filter((a) => canView(u, a));

describe('hak lihat per area', () => {
  it('teknisi (peran per properti, keluhan saja) hanya melihat keluhan', () => {
    const teknisi = buildAuthUser(
      {
        id: 'u1',
        name: 'Teknisi',
        email: 't@x.id',
        role: 'STAFF',
        roleDef: { id: 'r1', name: 'Teknisi', permissions: ['ticket.handle'] },
      },
      props,
      [{ propertyId: 'p-cld', permissions: ['ticket.handle'] }],
    );
    expect(visible(teknisi)).toEqual(['tickets']);
  });

  it('peran kustom global dengan keluhan saja juga hanya melihat keluhan', () => {
    const u = buildAuthUser(
      {
        id: 'u2',
        name: 'Teknisi Pusat',
        email: 'tp@x.id',
        role: 'CUSTOM_GLOBAL',
        roleDef: { id: 'r2', name: 'Teknisi', permissions: ['ticket.handle'] },
      },
      props,
      [],
    );
    expect(visible(u)).toEqual(['tickets']);
  });

  it('staff penuh melihat semua area operasional, tanpa izin keluhan tidak melihat keluhan', () => {
    const staff = buildAuthUser(
      { id: 'u3', name: 'Budi', email: 'b@x.id', role: 'STAFF' },
      props,
      [
        {
          propertyId: 'p-bgr',
          permissions: ['booking.create', 'checkin', 'payment.verify'],
        },
      ],
    );
    expect(visible(staff)).toEqual([
      'rooms',
      'tenants',
      'contracts',
      'billing',
      'inspections',
      'reports',
    ]);
  });

  it('Owner dan Super Admin melihat semua area', () => {
    for (const role of ['OWNER', 'SUPERADMIN'] as const) {
      const u = buildAuthUser(
        { id: role, name: role, email: `${role}@x.id`, role },
        props,
        [],
      );
      expect(visible(u)).toEqual(AREAS);
    }
  });
});
