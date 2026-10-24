/** Mobile platforms (Prisma enum `MobileOS`). */
export const MobilePlatform = { IOS: 'IOS', ANDROID: 'ANDROID' } as const;
export type MobilePlatform =
  (typeof MobilePlatform)[keyof typeof MobilePlatform];

export interface ActiveBinding {
  id: string;
  installationId: string;
}

export type BindingDecision =
  | { action: 'KEEP'; bindingId: string }
  | { action: 'BIND' }
  | { action: 'REBIND'; previousBindingId: string }
  | { action: 'CONFLICT' };

/**
 * NFR-S2: a student is bound to one phone at a time. Moving to another phone
 * needs re-authentication, which the caller provides by asking for the
 * password again together with `rebindRequested`.
 */
export function decideBinding(
  current: ActiveBinding | null,
  installationId: string,
  rebindRequested: boolean,
): BindingDecision {
  if (!current) return { action: 'BIND' };
  if (current.installationId === installationId) {
    return { action: 'KEEP', bindingId: current.id };
  }
  return rebindRequested
    ? { action: 'REBIND', previousBindingId: current.id }
    : { action: 'CONFLICT' };
}
