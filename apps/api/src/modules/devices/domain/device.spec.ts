import {
  hashPairingCode,
  isOverdue,
  isReportableState,
  normalisePairingCode,
  PAIRING_CODE_PATTERN,
} from './device.js';

describe('Physical Master rules', () => {
  it('normalises pairing codes as typed by the admin', () => {
    expect(normalisePairingCode(' k7q2-m9xd ')).toBe('K7Q2M9XD');
    expect(PAIRING_CODE_PATTERN.test('K7Q2M9XD')).toBe(true);
    expect(PAIRING_CODE_PATTERN.test('K7Q2M9XI')).toBe(false);
    expect(hashPairingCode('PM-0001', 'k7q2-m9xd')).toBe(
      hashPairingCode('PM-0001', 'K7Q2M9XD'),
    );
    expect(hashPairingCode('PM-0001', 'K7Q2M9XD')).not.toBe(
      hashPairingCode('PM-0002', 'K7Q2M9XD'),
    );
  });

  it('accepts only Fig. 12 states from the device', () => {
    expect(isReportableState('SAFE_HOLD')).toBe(true);
    expect(isReportableState('DECOMMISSIONED')).toBe(false);
    expect(isReportableState('SLEEPING')).toBe(false);
  });

  it('decides when a device is overdue (UC-15 2a)', () => {
    const now = new Date('2026-11-09T06:00:00Z');
    expect(isOverdue(new Date('2026-11-09T05:45:00Z'), now, 15)).toBe(false);
    expect(isOverdue(new Date('2026-11-09T05:44:59Z'), now, 15)).toBe(true);
  });
});
