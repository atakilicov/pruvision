import type { NextConfig } from 'next';

// Cache Components stay off: every panel page shows per-user, per-request data,
// so there is no static shell worth prerendering (see sdd/web-design.md).
const nextConfig: NextConfig = {
  transpilePackages: ['@pruvision/contracts'],
  experimental: {
    // Import files may be up to 10 MB (UC-13); the API enforces the limit.
    serverActions: { bodySizeLimit: '11mb' },
    proxyClientMaxBodySize: '11mb',
  },
};

export default nextConfig;
