# PRUVISION web panel

Institution Admin panel and platform console (Next.js 16). The design is in [`sdd/web-design.md`](../../sdd/web-design.md); the screens follow `ui/PRUVISION_UI_22COMP1035.pdf`.

```bash
# API running on :3000 (see apps/api/README.md)
cp .env.example .env.local     # API_BASE_URL
pnpm dev                       # http://localhost:3001 — ayse@demo.edu.tr (Institution Admin),
                               # superadmin@ / sysadmin@pruvision.local (platform); password Pruvision2026
pnpm typecheck && pnpm lint
```

After API changes, regenerate the contract types:

```bash
pnpm --filter @pruvision/api openapi:export && pnpm --filter @pruvision/contracts generate
```

**E2E** (Playwright, system Chrome). Once, create and seed the e2e database:

```bash
createdb pruvision_e2e_web
DATABASE_URL=…/pruvision_e2e_web pnpm --filter @pruvision/api exec prisma migrate deploy
DATABASE_URL=…/pruvision_e2e_web pnpm --filter @pruvision/api exec prisma db seed
```

Then build both apps and run `pnpm test:e2e`. Use `E2E_DATABASE_URL` to point at another database.
