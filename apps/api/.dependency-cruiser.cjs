/**
 * Module boundary rules (sdd/api-design.md §2). Run with `pnpm depcheck`.
 * @type {import('dependency-cruiser').IConfiguration}
 */
module.exports = {
  forbidden: [
    {
      name: 'module-public-api-only',
      comment:
        'A module may use another module only through its index.ts (public API).',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/modules/[^/]+/',
        pathNot: ['^src/modules/$1/', '^src/modules/[^/]+/index\\.ts$'],
      },
    },
    {
      name: 'shared-is-module-agnostic',
      comment: 'The shared kernel must not depend on any business module.',
      severity: 'error',
      from: { path: '^src/shared/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'domain-is-pure',
      comment:
        'domain/ folders hold plain TypeScript: no framework, ORM, transport or infrastructure.',
      severity: 'error',
      from: { path: '/domain/' },
      to: {
        path: [
          'node_modules/(@nestjs|@prisma|bullmq|mqtt|express|class-validator|class-transformer)/',
          '^src/generated/',
          '/infrastructure/',
          '\\.(controller|repository|service|module)\\.ts$',
        ],
      },
    },
    {
      name: 'no-prisma-in-http-layer',
      comment:
        'Controllers and request DTOs must not use the database client; response DTOs may import model types.',
      severity: 'error',
      from: { path: ['\\.controller\\.ts$', '/dto/.+\\.(dto|query)\\.ts$'] },
      to: { path: ['^src/generated/', '^src/shared/prisma/'] },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '^src/generated/' },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
