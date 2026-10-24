/** Sources a student app can submit (api-design §7.2). */
export type ClaimSource = 'BLE' | 'QR_CODE' | 'NFC_TAG';
/** Stored source (analysis enum `EvidenceSource`). */
export type EvidenceSource =
  'PHYSICAL_MASTER' | 'MOBILE_MASTER' | 'QR_CODE' | 'NFC_TAG';

export type RejectionReason =
  | 'SESSION_NOT_FOUND'
  | 'NOT_ENROLLED'
  | 'SESSION_NOT_ACTIVE'
  | 'IDENTIFIER_INVALID'
  | 'WINDOW_CLOSED'
  | 'ADDITIONAL_EVIDENCE_DISABLED'
  | 'ADDITIONAL_EVIDENCE_ALREADY_USED'
  | 'DEVICE_NOT_BOUND'
  | 'SOURCE_NOT_SUPPORTED';

/** Stored for transparency but not counted (Fig. 9: "excluded from automatic verification"). */
export type ExclusionReason = 'OUTSIDE_WINDOW' | 'TOO_OLD' | 'CLOCK_INVALID';

export interface WindowRef {
  id: string;
  index: number;
  startsAt: Date;
  endsAt: Date;
}

export interface EvidenceClaim {
  source: ClaimSource;
  /** BLE identifier as hex. */
  identifier?: string;
  /** QR payload or NFC message. */
  token?: string;
  /** Phone time, already corrected for clock skew. */
  observedAt: Date;
}

export interface VerificationContext {
  sessionId: string;
  masterType: 'PHYSICAL' | 'MOBILE';
  additionalEvidenceEnabled: boolean;
  /** Null until the session has started. */
  toleranceMinutes: number | null;
  windows: WindowRef[];
  secret: Buffer;
  receivedAt: Date;
}

export type Verification =
  | { outcome: 'VALID'; window: WindowRef; source: EvidenceSource }
  | {
      outcome: 'EXCLUDED';
      window: WindowRef;
      source: EvidenceSource;
      reason: ExclusionReason;
    }
  | { outcome: 'REJECTED'; reason: RejectionReason };

/**
 * One strategy per evidence source (AD-11). The rule engine only counts
 * windows with valid evidence, so a new source needs only a new verifier.
 */
export interface EvidenceVerifier {
  readonly source: ClaimSource;
  verify(claim: EvidenceClaim, context: VerificationContext): Verification;
}

export function isAdditionalEvidence(source: EvidenceSource): boolean {
  return source === 'QR_CODE' || source === 'NFC_TAG';
}
