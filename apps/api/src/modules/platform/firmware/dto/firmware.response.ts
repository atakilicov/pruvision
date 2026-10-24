import type {
  ReleaseWithRollouts,
  RolloutWithTargets,
} from '../firmware.service.js';

type TargetStatus =
  'PENDING' | 'DOWNLOADING' | 'SUCCEEDED' | 'ROLLED_BACK' | 'FAILED';

export class RolloutProgressResponse {
  total: number;
  pending: number;
  downloading: number;
  succeeded: number;
  /** Rolled back or failed (4a). */
  failed: number;
}

export class FirmwareReleaseResponse {
  id: string;
  version: string;
  sha256: string;
  notes: string | null;
  createdAt: Date;
  /** All roll-outs of this release together. */
  progress: RolloutProgressResponse;
  rolloutIds: string[];

  static from(release: ReleaseWithRollouts): FirmwareReleaseResponse {
    return {
      id: release.id,
      version: release.version,
      sha256: release.sha256,
      notes: release.notes,
      createdAt: release.createdAt,
      progress: progress(release.rollouts.flatMap((r) => r.targets)),
      rolloutIds: release.rollouts.map((r) => r.id),
    };
  }
}

export class RolloutTargetResponse {
  deviceId: string;
  status: TargetStatus;
  error: string | null;
  updatedAt: Date;
}

export class FirmwareRolloutResponse {
  id: string;
  releaseId: string;
  version: string;
  createdAt: Date;
  progress: RolloutProgressResponse;
  targets: RolloutTargetResponse[];

  static from(rollout: RolloutWithTargets): FirmwareRolloutResponse {
    return {
      id: rollout.id,
      releaseId: rollout.releaseId,
      version: rollout.release.version,
      createdAt: rollout.createdAt,
      progress: progress(rollout.targets),
      targets: rollout.targets.map((t) => ({
        deviceId: t.deviceId,
        status: t.status,
        error: t.error,
        updatedAt: t.updatedAt,
      })),
    };
  }
}

function progress(
  targets: { status: TargetStatus }[],
): RolloutProgressResponse {
  const count = (...statuses: TargetStatus[]) =>
    targets.filter((t) => statuses.includes(t.status)).length;
  return {
    total: targets.length,
    pending: count('PENDING'),
    downloading: count('DOWNLOADING'),
    succeeded: count('SUCCEEDED'),
    failed: count('ROLLED_BACK', 'FAILED'),
  };
}
