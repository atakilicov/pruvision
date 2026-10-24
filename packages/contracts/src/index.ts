// Types of the PRUVISION API, generated from openapi.json (`pnpm --filter @pruvision/contracts generate`).
// Regenerate after API changes: `pnpm --filter @pruvision/api openapi:export` first.
export type { components, operations, paths } from './api.js';

import type { components } from './api.js';

/** Response and request bodies by schema name, e.g. `Schema<'UserResponse'>`. */
export type Schema<Name extends keyof components['schemas']> = components['schemas'][Name];
