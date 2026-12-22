import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["mongoose", "bcryptjs", "nodemailer"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
