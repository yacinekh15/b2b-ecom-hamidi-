import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Almost every page depends on the session (prices, permissions, language
  // cookie), so we use the classic dynamic rendering model instead of
  // Cache Components / Partial Prerendering.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: {
      // CSV import sends up to 5 000 rows; photos go straight to Storage.
      bodySizeLimit: "8mb",
    },
  },
};

export default withNextIntl(nextConfig);
