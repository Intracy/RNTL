import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@react-pdf/renderer", "sharp", "pg", "opentype.js"],
  outputFileTracingIncludes: { "/**": ["./node_modules/@fontsource/barlow/files/*latin-*-normal.woff", "./node_modules/@fontsource/barlow-semi-condensed/files/*latin-*-normal.woff"] },
  experimental: { serverActions: { bodySizeLimit: "26mb" } },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
    ] }];
  },
};
export default config;
