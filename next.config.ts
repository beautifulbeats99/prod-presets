import type { NextConfig } from "next";

const supabaseHostname = (() => {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).hostname;
  } catch {
    return null;
  }
})();

const remotePatterns: NonNullable<NextConfig["images"]>["remotePatterns"] = [
  {
    protocol: "https",
    hostname: "**.supabase.co",
  },
  {
    protocol: "https",
    hostname: "dxuofqigebwukpelrbvw.supabase.co",
  },
  {
    protocol: "https",
    hostname: "lh3.googleusercontent.com",
  },
  {
    protocol: "https",
    hostname: "**.googleusercontent.com",
  },
];

if (
  supabaseHostname &&
  supabaseHostname !== "dxuofqigebwukpelrbvw.supabase.co" &&
  !supabaseHostname.endsWith(".supabase.co")
) {
  remotePatterns.push({
    protocol: "https",
    hostname: supabaseHostname,
  });
}

const nextConfig: NextConfig = {
  images: {
    qualities: [75, 80],
    remotePatterns,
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
