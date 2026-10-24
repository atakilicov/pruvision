import { describe, expect, it } from 'vitest';
import {
  FIRMWARE_VERSION,
  nextRolloutStatus,
  slugify,
} from './platform-rules.js';

describe('platform domain', () => {
  it('derives institution short names', () => {
    expect(slugify('Işık Üniversitesi')).toBe('isik-universitesi');
    expect(slugify('  Çukurova / Adana  ')).toBe('cukurova-adana');
    expect(slugify('!!!')).toBe('institution');
  });

  it('accepts firmware versions', () => {
    expect(FIRMWARE_VERSION.test('1.2.0')).toBe(true);
    expect(FIRMWARE_VERSION.test('1.2.1-rc1')).toBe(true);
    expect(FIRMWARE_VERSION.test('v1.2')).toBe(false);
  });

  it('moves roll-out targets forward only', () => {
    expect(nextRolloutStatus('PENDING', {})).toBe('DOWNLOADING');
    expect(nextRolloutStatus('DOWNLOADING', { result: 'ROLLED_BACK' })).toBe(
      'ROLLED_BACK',
    );
    expect(nextRolloutStatus('SUCCEEDED', {})).toBe('SUCCEEDED');
    expect(nextRolloutStatus('FAILED', { result: 'SUCCEEDED' })).toBe('FAILED');
  });
});
