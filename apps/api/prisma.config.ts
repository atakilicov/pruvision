import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  // One schema file per module; see prisma/schema/.
  schema: 'prisma/schema',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
