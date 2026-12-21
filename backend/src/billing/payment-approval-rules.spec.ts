import {
  currentStep,
  decideBlock,
  levelsFor,
  policyProblems,
  type StepState,
} from './payment-approval-rules';

const step = (
  n: number,
  roleIds: string[],
  status: StepState['status'] = 'PENDING',
  decidedById: string | null = null,
): StepState => ({ step: n, roleIds, status, decidedById });

describe('persetujuan pembayaran bertingkat', () => {
  const levels = [
    { name: 'Staff', roleIds: ['r-staff'], minAmount: 0 },
    { name: 'Super Admin', roleIds: ['r-admin'], minAmount: 0 },
    { name: 'Owner', roleIds: ['r-owner'], minAmount: 5_000_000 },
  ];

  it('tingkat berlaku sesuai nominal', () => {
    expect(levelsFor(levels, 1_500_000).map((l) => l.name)).toEqual([
      'Staff',
      'Super Admin',
    ]);
    expect(levelsFor(levels, 5_000_000)).toHaveLength(3);
  });

  it('tahap saat ini = PENDING terendah; selesai/ditolak → null', () => {
    expect(
      currentStep([step(2, ['b']), step(1, ['a'], 'APPROVED', 'u1')])?.step,
    ).toBe(2);
    expect(currentStep([step(1, ['a'], 'APPROVED', 'u1')])).toBeNull();
    expect(
      currentStep([step(1, ['a'], 'REJECTED'), step(2, ['b'])]),
    ).toBeNull();
  });

  it('hanya peran tahap saat ini yang boleh memutus', () => {
    const steps = [step(1, ['r-staff']), step(2, ['r-owner'])];
    const owner = { id: 'u-owner', roleId: 'r-owner', isGlobal: true };
    const staff = { id: 'u-staff', roleId: 'r-staff', isGlobal: false };
    const opts = { distinct: true, verifyAtProperty: true };
    expect(decideBlock(owner, steps, opts)).toBe('NOT_YOUR_STEP');
    expect(decideBlock(staff, steps, opts)).toBeNull();
    expect(
      decideBlock(staff, steps, { distinct: true, verifyAtProperty: false }),
    ).toBe('NO_PROPERTY_ACCESS');
    const after = [step(1, ['r-staff'], 'APPROVED', 'u-staff'), steps[1]];
    expect(decideBlock(owner, after, opts)).toBeNull();
  });

  it('satu orang tidak boleh memutus dua tahap bila distinct', () => {
    const steps = [
      step(1, ['r-admin'], 'APPROVED', 'u-admin'),
      step(2, ['r-admin', 'r-owner']),
    ];
    const admin = { id: 'u-admin', roleId: 'r-admin', isGlobal: true };
    expect(
      decideBlock(admin, steps, { distinct: true, verifyAtProperty: true }),
    ).toBe('SAME_APPROVER');
    expect(
      decideBlock(admin, steps, { distinct: false, verifyAtProperty: true }),
    ).toBeNull();
  });

  it('validasi kebijakan', () => {
    expect(policyProblems(levels)).toEqual([]);
    expect(policyProblems([])).toContain('Minimal satu tingkat persetujuan.');
    expect(
      policyProblems([{ name: 'A', roleIds: ['x'], minAmount: 100 }])[0],
    ).toContain('Tingkat pertama');
    expect(
      policyProblems([
        { name: 'A', roleIds: ['x'], minAmount: 0 },
        { name: 'B', roleIds: [], minAmount: 0 },
      ])[0],
    ).toContain('belum punya peran');
    expect(
      policyProblems([
        { name: 'A', roleIds: ['x'], minAmount: 0 },
        { name: 'B', roleIds: ['y'], minAmount: 500 },
        { name: 'C', roleIds: ['z'], minAmount: 100 },
      ])[0],
    ).toContain('tidak boleh lebih kecil');
  });
});
