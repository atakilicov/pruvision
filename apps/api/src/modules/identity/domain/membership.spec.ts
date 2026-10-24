import { assertKeepsAnAdmin } from './membership.js';

describe('last admin protection (UC-11 4a)', () => {
  const admin = {
    status: 'ACTIVE' as const,
    roles: ['INSTITUTION_ADMIN' as const],
  };
  const instructor = {
    status: 'ACTIVE' as const,
    roles: ['INSTRUCTOR' as const],
  };

  it('rejects removing the role or status of the last active admin', () => {
    expect(() => assertKeepsAnAdmin(admin, instructor, 1)).toThrowError(
      expect.objectContaining({ code: 'LAST_ADMIN' }),
    );
    expect(() =>
      assertKeepsAnAdmin(admin, { ...admin, status: 'INACTIVE' }, 1),
    ).toThrowError(expect.objectContaining({ code: 'LAST_ADMIN' }));
  });

  it('allows it when another active admin exists, and ignores non-admins', () => {
    expect(() => assertKeepsAnAdmin(admin, instructor, 2)).not.toThrow();
    expect(() =>
      assertKeepsAnAdmin(instructor, { ...instructor, status: 'INACTIVE' }, 1),
    ).not.toThrow();
  });
});
