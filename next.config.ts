import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  turbopack: {},
  adapterPath: path.resolve("./vercel-adapter.js"),
  async redirects() {
    // Old address: send pages to jobuls.app. /api stays put so payment and sign-in callbacks still registered
    // against jobyra.app keep working (they do not follow redirects).
    const oldHosts = ['jobyra.app', 'www.jobyra.app']
    return [
      ...oldHosts.flatMap((value) => [
        { source: '/', has: [{ type: 'host' as const, value }], destination: 'https://jobuls.app/', permanent: true },
        { source: '/:path((?!api/).*)', has: [{ type: 'host' as const, value }], destination: 'https://jobuls.app/:path', permanent: true },
      ]),
      { source: '/dashboard/revenue', destination: '/dashboard/reports', permanent: false },
      { source: '/dashboard/expenses', destination: '/dashboard', permanent: false },
    ]
  },
};

export default nextConfig;