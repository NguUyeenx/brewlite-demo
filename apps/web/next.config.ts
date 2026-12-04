import type { NextConfig } from "next";

function buildConnectSources(): string {
  const sources = new Set<string>([
    "'self'",
    'http://localhost:3001',
    'http://127.0.0.1:4174',
    'https://brew-lite2-backend.onrender.com',
    'https://*.onrender.com',
  ]);
  const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (configuredApiUrl) {
    try {
      sources.add(new URL(configuredApiUrl).origin);
    } catch {
      // Ignore malformed env values during local/CI static checks.
    }
  }
  return [...sources].join(' ');
}

function buildImageSources(): string {
  const sources = new Set<string>([
    "'self'",
    'data:',
    'blob:',
    'https:',
    'http://localhost:3001',
    'http://127.0.0.1:4174',
  ]);
  const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (configuredApiUrl) {
    try {
      sources.add(new URL(configuredApiUrl).origin);
    } catch {
      // Ignore relative paths like /api or malformed values.
    }
  }
  return [...sources].join(' ');
}

const cspDirectives = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  `img-src ${buildImageSources()}`,
  "font-src 'self' data:",
  "worker-src 'self'",
  `connect-src ${buildConnectSources()}`,
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  output: 'standalone',
  devIndicators: false,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'cms.vietnamcoracle.com',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'photo.znews.vn',
      },
      {
        protocol: 'https',
        hostname: 'artfultea.com',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: cspDirectives },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
