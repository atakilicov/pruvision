import { timingSafeEqual } from 'node:crypto';
import {
  isValidQrMac,
  parseQrPayload,
} from '../../../shared/identifiers/qr-token.js';
import {
  BLE_TOKEN_BYTES,
  deriveWindowToken,
} from '../../../shared/identifiers/window-token.js';
import type {
  ClaimSource,
  EvidenceVerifier,
  Verification,
  VerificationContext,
  WindowRef,
} from './evidence.js';
import { timingProblem } from './evidence-timing.js';

const BLE_IDENTIFIER = /^[0-9a-f]{16}(?:[0-9a-f]{16})?$/i;

/**
 * UC-03: the identifier must be the token of one of the session's windows
 * (8 or 16 bytes, depending on the on-air encoding chosen in WP3), observed
 * within that window ± tolerance.
 */
export const bleVerifier: EvidenceVerifier = {
  source: 'BLE',
  verify(claim, context): Verification {
    if (context.windows.length === 0 || context.toleranceMinutes === null) {
      return { outcome: 'REJECTED', reason: 'SESSION_NOT_ACTIVE' };
    }
    if (!claim.identifier || !BLE_IDENTIFIER.test(claim.identifier)) {
      return { outcome: 'REJECTED', reason: 'IDENTIFIER_INVALID' };
    }
    const received = Buffer.from(claim.identifier, 'hex');
    const window = context.windows.find((w) => {
      const expected = deriveWindowToken(
        context.secret,
        'BLE',
        w.index,
        BLE_TOKEN_BYTES,
      );
      return timingSafeEqual(received, expected.subarray(0, received.length));
    });
    if (!window) return { outcome: 'REJECTED', reason: 'IDENTIFIER_INVALID' };

    const source =
      context.masterType === 'MOBILE' ? 'MOBILE_MASTER' : 'PHYSICAL_MASTER';
    const problem = timingProblem(
      claim.observedAt,
      context.receivedAt,
      window,
      context.toleranceMinutes,
    );
    return problem
      ? { outcome: 'EXCLUDED', window, source, reason: problem }
      : { outcome: 'VALID', window, source };
  },
};

/**
 * UC-04: a QR code of this session and window, only while additional evidence
 * is enabled. A photo of the code can be forwarded, so the server's receive
 * time must fall inside the window (4a), not the phone's observation time.
 */
export const qrVerifier: EvidenceVerifier = {
  source: 'QR_CODE',
  verify(claim, context): Verification {
    if (!context.additionalEvidenceEnabled) {
      return { outcome: 'REJECTED', reason: 'ADDITIONAL_EVIDENCE_DISABLED' };
    }
    const parsed = claim.token ? parseQrPayload(claim.token) : null;
    const window: WindowRef | undefined =
      parsed &&
      parsed.sessionId === context.sessionId &&
      isValidQrMac(parsed, context.secret)
        ? context.windows.find((w) => w.index === parsed.windowIndex)
        : undefined;
    if (!window || context.toleranceMinutes === null) {
      return { outcome: 'REJECTED', reason: 'IDENTIFIER_INVALID' };
    }
    if (
      timingProblem(
        context.receivedAt,
        context.receivedAt,
        window,
        context.toleranceMinutes,
      )
    ) {
      return { outcome: 'REJECTED', reason: 'WINDOW_CLOSED' };
    }
    return { outcome: 'VALID', window, source: 'QR_CODE' };
  },
};

/** NFC needs tags with a per-tap MAC (api-design §7.1); disabled until such tags are installed. */
export const nfcVerifier: EvidenceVerifier = {
  source: 'NFC_TAG',
  verify: () => ({ outcome: 'REJECTED', reason: 'SOURCE_NOT_SUPPORTED' }),
};

const VERIFIERS = new Map<ClaimSource, EvidenceVerifier>(
  [bleVerifier, qrVerifier, nfcVerifier].map((v) => [v.source, v]),
);

export function verifierFor(source: ClaimSource): EvidenceVerifier {
  const verifier = VERIFIERS.get(source);
  if (!verifier) throw new Error(`No verifier for ${source}`);
  return verifier;
}

export function verify(
  claim: Parameters<EvidenceVerifier['verify']>[0],
  context: VerificationContext,
) {
  return verifierFor(claim.source).verify(claim, context);
}
