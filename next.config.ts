import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["mongoose", "bcryptjs", "nodemailer"],
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_SOCKET_ENABLED:
      process.env.NEXT_PUBLIC_SOCKET_ENABLED ??
      (process.env.VERCEL && !process.env.NEXT_PUBLIC_SOCKET_URL ? "false" : "true"),
  },
};

export default nextConfig;
