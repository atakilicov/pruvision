import type { NextConfig } from 'next';

// Cache Components stay off: every panel page shows per-user, per-request data,
// so there is no static shell worth prerendering (see sdd/web-design.md).
const nextConfig: NextConfig = {
  transpilePackages: ['@pruvision/contracts'],
  // A self-contained server (`.next/standalone`) for deployment on a plain VM.
  output: 'standalone',
  // The product page's pictures: a returning visitor should not ask for every film frame again.
  headers: async () => [
    {
      source: '/site/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
    },
  ],
  experimental: {
    // Import files may be up to 10 MB (UC-13); the API enforces the limit.
    serverActions: { bodySizeLimit: '11mb' },
    proxyClientMaxBodySize: '11mb',
  },
};

export default nextConfig;
