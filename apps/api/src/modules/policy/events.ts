/** Published by the policy module; window plans of future sessions may change. */
export const POLICY_CHANGED = 'policy.PolicyChanged';

export interface PolicyChangedEvent {
  /** Null for the institution default. */
  courseId: string | null;
}
