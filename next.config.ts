import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import path from "node:path";

let liveZip = "";
try {
  const buildVersionText = readFileSync(
    path.join(process.cwd(), "BUILD-VERSION.txt"),
    "utf8",
  );
  const semver = buildVersionText.match(/v?(\d+\.\d+\.\d+)/i);
  if (semver) {
    liveZip = `/SmartBill%20${semver[1]}.zip`;
  } else {
    const legacy = buildVersionText.match(/v(\d+)/i);
    if (legacy) liveZip = `/smartbill-source-v${legacy[1]}.zip`;
  }
} catch {
}

const nextConfig: NextConfig = {
  output: "standalone",
  devIndicators: false,
  allowedDevOrigins: ["*.space-z.ai", "localhost"],
  typescript: {
    ignoreBuildErrors: false,
  },
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    optimizePackageImports: [
      "recharts",
    ],
  },

  async redirects() {
    if (!liveZip) return [];
    return [
      {
        source: "/smartbill-source-v20.zip",
        destination: liveZip,
        permanent: false,
      },
      {
        source: "/smartbill-source-v21.zip",
        destination: liveZip,
        permanent: false,
      },
      {
        source: "/smartbill-source-v37.zip",
        destination: liveZip,
        permanent: false,
      },
      {
        source: "/smartbill-source.zip",
        destination: liveZip,
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
