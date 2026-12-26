import { describe, expect, it } from 'vitest';
import { authTracker, clientTracker } from './rate-limit.js';

describe('rate-limit trackers', () => {
  it('counts a signed-in request against its token, not the shared address', () => {
    const a = clientTracker({ ip: '10.0.0.1', headers: { authorization: 'Bearer aaa' } });
    const b = clientTracker({ ip: '10.0.0.1', headers: { authorization: 'Bearer bbb' } });
    expect(a).not.toBe(b);
    expect(a).toBe(clientTracker({ ip: '10.9.9.9', headers: { authorization: 'Bearer aaa' } }));
    expect(a).not.toContain('aaa');
  });

  it('counts anonymous requests by address', () => {
    expect(clientTracker({ ip: '10.0.0.1', headers: {} })).toBe('10.0.0.1');
    expect(clientTracker({ ip: '10.0.0.1', headers: { authorization: 'Basic x' } })).toBe('10.0.0.1');
  });

  it('counts sign-in by address whatever the request carries, and a refresh by its token', () => {
    const login = { ip: '10.0.0.1', path: '/api/v1/auth/login', headers: { authorization: 'Bearer forged' }, body: { refreshToken: 'x' } };
    expect(authTracker(login)).toBe('10.0.0.1');
    const refresh = (token: unknown) => authTracker({ ip: '10.0.0.1', path: '/api/v1/auth/refresh', body: { refreshToken: token } });
    expect(refresh('one')).not.toBe(refresh('two'));
    expect(refresh('one')).not.toContain('one');
    expect(refresh(undefined)).toBe('10.0.0.1');
  });
});
