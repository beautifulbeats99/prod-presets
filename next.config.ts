import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    qualities: [75, 80],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
  async rewrites() {
    return [
      { source: "/presets", destination: "/" },
      { source: "/packs", destination: "/" },
      { source: "/library", destination: "/" },
    ];
  },
};

export default nextConfig;
