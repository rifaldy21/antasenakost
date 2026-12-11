import { paginate, toSkipTake } from './pagination';

describe('pagination', () => {
  it('menghitung skip/take', () =>
    expect(toSkipTake({ page: 3, pageSize: 20 })).toEqual({
      skip: 40,
      take: 20,
    }));

  it('menghitung total halaman minimal 1', () => {
    expect(paginate([], 0, { page: 1, pageSize: 20 }).meta.totalPages).toBe(1);
    expect(paginate([1], 41, { page: 1, pageSize: 20 }).meta.totalPages).toBe(
      3,
    );
  });
});
