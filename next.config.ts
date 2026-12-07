import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/presets", destination: "/" },
      { source: "/packs", destination: "/" },
      { source: "/packs/:slug", destination: "/" },
      { source: "/library", destination: "/" },
    ];
  },
};

export default nextConfig;
