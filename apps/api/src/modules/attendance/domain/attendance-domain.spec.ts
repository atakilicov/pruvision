import { qrPayload } from '../../../shared/identifiers/qr-token.js';
import { bleToken } from '../../../shared/identifiers/window-token.js';
import {
  evaluate,
  statusAfterEvaluation,
  statusAfterMark,
  statusAfterReview,
} from './evaluation.js';
import type { VerificationContext } from './evidence.js';
import { correctObservedAt } from './evidence-timing.js';
import { verify } from './verifiers.js';

const at = (time: string) => new Date(`2026-11-12T${time}:00.000Z`);
const secret = Buffer.alloc(32, 9);
const sessionId = '0193a5f0-1111-7aaa-8bbb-000000000001';
const windows = [1, 2, 3, 4].map((index) => ({
  id: `w${index}`,
  index,
  startsAt: at(`09:${String((index - 1) * 10).padStart(2, '0')}`),
  endsAt: at(`09:${String(index * 10).padStart(2, '0')}`),
}));
const context = (
  overrides: Partial<VerificationContext> = {},
): VerificationContext => ({
  sessionId,
  masterType: 'PHYSICAL',
  additionalEvidenceEnabled: true,
  toleranceMinutes: 5,
  windows,
  secret,
  receivedAt: at('09:12'),
  ...overrides,
});

describe('BLE verification (UC-03)', () => {
  it('accepts the token of a window observed inside it, also as 8-byte prefix', () => {
    const full = verify(
      {
        source: 'BLE',
        identifier: bleToken(secret, 2),
        observedAt: at('09:11'),
      },
      context(),
    );
    const prefix = verify(
      {
        source: 'BLE',
        identifier: bleToken(secret, 2).slice(0, 16),
        observedAt: at('09:11'),
      },
      context(),
    );
    expect(full).toMatchObject({
      outcome: 'VALID',
      window: { index: 2 },
      source: 'PHYSICAL_MASTER',
    });
    expect(prefix).toMatchObject({ outcome: 'VALID', window: { index: 2 } });
  });

  it('rejects tokens of other sessions and before the start', () => {
    const other = bleToken(Buffer.alloc(32, 1), 2);
    expect(
      verify(
        { source: 'BLE', identifier: other, observedAt: at('09:11') },
        context(),
      ),
    ).toEqual({
      outcome: 'REJECTED',
      reason: 'IDENTIFIER_INVALID',
    });
    expect(
      verify(
        {
          source: 'BLE',
          identifier: bleToken(secret, 1),
          observedAt: at('09:01'),
        },
        context({ windows: [], toleranceMinutes: null }),
      ),
    ).toEqual({ outcome: 'REJECTED', reason: 'SESSION_NOT_ACTIVE' });
  });

  it('excludes observations outside window ± tolerance, too old or from the future (SCN-03)', () => {
    const token = bleToken(secret, 1);
    const outcome = (observedAt: Date, receivedAt = at('09:12')) =>
      verify(
        { source: 'BLE', identifier: token, observedAt },
        context({ receivedAt }),
      );

    expect(outcome(at('09:14'))).toMatchObject({ outcome: 'VALID' }); // within 5 min after W1
    expect(outcome(at('09:16'), at('09:20'))).toMatchObject({
      outcome: 'EXCLUDED',
      reason: 'OUTSIDE_WINDOW',
    });
    expect(
      outcome(at('09:05'), new Date('2026-11-13T09:06:00Z')),
    ).toMatchObject({ reason: 'TOO_OLD' });
    expect(outcome(at('09:05'), at('09:00'))).toMatchObject({
      reason: 'CLOCK_INVALID',
    });
  });

  it('corrects the phone clock by the measured offset', () => {
    // The phone is 3 minutes behind: it sent at 09:09 by its clock, the server received at 09:12.
    expect(correctObservedAt(at('09:08'), at('09:09'), at('09:12'))).toEqual(
      at('09:11'),
    );
  });
});

describe('QR verification (UC-04, SCN-05)', () => {
  const qr = (index: number, id = sessionId) => qrPayload(id, index, secret);

  it('accepts the current window code only while additional evidence is enabled', () => {
    expect(
      verify(
        { source: 'QR_CODE', token: qr(2), observedAt: at('09:12') },
        context(),
      ),
    ).toMatchObject({
      outcome: 'VALID',
      source: 'QR_CODE',
      window: { index: 2 },
    });
    expect(
      verify(
        { source: 'QR_CODE', token: qr(2), observedAt: at('09:12') },
        context({ additionalEvidenceEnabled: false }),
      ),
    ).toEqual({ outcome: 'REJECTED', reason: 'ADDITIONAL_EVIDENCE_DISABLED' });
  });

  it('rejects expired codes by the server time and codes of other sessions (4a)', () => {
    expect(
      verify(
        { source: 'QR_CODE', token: qr(1), observedAt: at('09:05') },
        context({ receivedAt: at('09:20') }),
      ),
    ).toEqual({ outcome: 'REJECTED', reason: 'WINDOW_CLOSED' });
    expect(
      verify(
        {
          source: 'QR_CODE',
          token: qr(2, '0193a5f0-1111-7aaa-8bbb-000000000002'),
          observedAt: at('09:12'),
        },
        context(),
      ),
    ).toEqual({ outcome: 'REJECTED', reason: 'IDENTIFIER_INVALID' });
  });

  it('does not accept NFC until tags with a per-tap MAC exist', () => {
    expect(
      verify(
        { source: 'NFC_TAG', token: 'x', observedAt: at('09:12') },
        context(),
      ),
    ).toEqual({
      outcome: 'REJECTED',
      reason: 'SOURCE_NOT_SUPPORTED',
    });
  });
});

describe('rule engine (FR-06, NFR-R1)', () => {
  it('verifies with enough valid windows, otherwise asks for review (Fig. 2)', () => {
    const held = [1, 2, 3, 4];
    expect(
      evaluate({
        requiredCount: 3,
        heldWindows: held,
        validWindows: [1, 2, 3, 4, 4],
      }),
    ).toMatchObject({
      outcome: 'VERIFIED',
      validWindowCount: 4,
    });
    expect(
      evaluate({ requiredCount: 3, heldWindows: held, validWindows: [1, 4] }),
    ).toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      validWindowCount: 2,
    });
  });

  it('caps the requirement by the windows held and never verifies without windows', () => {
    expect(
      evaluate({ requiredCount: 3, heldWindows: [1, 2], validWindows: [1, 2] })
        .outcome,
    ).toBe('VERIFIED');
    expect(
      evaluate({ requiredCount: 3, heldWindows: [1, 2], validWindows: [3, 4] })
        .outcome,
    ).toBe('REVIEW_REQUIRED');
    expect(
      evaluate({ requiredCount: 3, heldWindows: [], validWindows: [] }).outcome,
    ).toBe('REVIEW_REQUIRED');
  });

  it('follows the record state machine (Fig. 11)', () => {
    expect(statusAfterEvaluation('PENDING', 'REVIEW_REQUIRED')).toBe(
      'REVIEW_REQUIRED',
    );
    expect(statusAfterEvaluation('REVIEW_REQUIRED', 'VERIFIED')).toBe(
      'VERIFIED',
    );
    expect(statusAfterEvaluation('VERIFIED', 'REVIEW_REQUIRED')).toBe(
      'VERIFIED',
    );
    expect(statusAfterEvaluation('MANUALLY_APPROVED', 'VERIFIED')).toBe(
      'MANUALLY_APPROVED',
    );
    expect(statusAfterReview('REVIEW_REQUIRED', 'APPROVED')).toBe(
      'MANUALLY_APPROVED',
    );
    expect(statusAfterReview('REVIEW_REQUIRED', 'REJECTED')).toBe('REJECTED');
    expect(() => statusAfterReview('VERIFIED', 'REJECTED')).toThrowError(
      expect.objectContaining({ code: 'RECORD_NOT_REVIEWABLE' }),
    );
  });

  it('lets the instructor mark present or absent by hand (I09)', () => {
    expect(statusAfterMark('PENDING', 'APPROVED')).toBe('MANUALLY_APPROVED');
    expect(statusAfterMark('VERIFIED', 'REJECTED')).toBe('REJECTED');
    expect(statusAfterMark('REJECTED', 'APPROVED')).toBe('MANUALLY_APPROVED');
    expect(statusAfterMark('MANUALLY_APPROVED', 'REJECTED')).toBe('REJECTED');
    expect(() => statusAfterMark('VERIFIED', 'APPROVED')).toThrowError(
      expect.objectContaining({ code: 'RECORD_ALREADY_MARKED' }),
    );
    expect(() => statusAfterMark('REJECTED', 'REJECTED')).toThrowError(
      expect.objectContaining({ code: 'RECORD_ALREADY_MARKED' }),
    );
    // Evidence arriving later leaves the instructor's decision alone.
    expect(statusAfterEvaluation('REJECTED', 'VERIFIED')).toBe('REJECTED');
  });
});
