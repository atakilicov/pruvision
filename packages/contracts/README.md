# @pruvision/contracts

Typed contract between `apps/api` and its clients. Do not edit `openapi.json` or `src/api.d.ts` by hand.

```bash
pnpm --filter @pruvision/api openapi:export      # API → openapi.json
pnpm --filter @pruvision/contracts generate      # openapi.json → src/api.d.ts
```
