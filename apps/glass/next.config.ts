import { join } from 'node:path';
import type { NextConfig } from 'next';
import { securityHeaders } from '../../packages/features/src/server';

const config: NextConfig = {
  transpilePackages: ['@booking/features', '@booking/contracts', '@booking/core'],
  output: 'standalone',
  outputFileTracingRoot: join(process.cwd(), '../..'),
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};
export default config;
