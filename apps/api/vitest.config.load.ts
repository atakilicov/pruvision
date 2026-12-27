import { mergeConfig } from 'vitest/config';
import e2e from './vitest.config.e2e.js';

// Performance requirements (NFR-P1, NFR-P2); run alone, not with the other tests.
export default mergeConfig(
  { ...e2e, test: { ...e2e.test, include: [] } },
  { test: { include: ['test/load/**/*.load-spec.ts'] } },
);
