import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // 12.10: traceability certificates are uploaded through a Server Action (up to 5 MB plus form fields).
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
};

export default nextConfig;
