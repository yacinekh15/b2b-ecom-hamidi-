import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Photos are resized in the browser before upload and served from R2 with
  // plain <img loading="lazy">: no Next.js image optimization (and no quota).
  // Almost every page depends on the session (prices, permissions, language
  // cookie), so we use the classic dynamic rendering model instead of
  // Cache Components / Partial Prerendering.
  cacheComponents: false,
  // Fonts embedded in the bon de commande PDF are read from disk at runtime
  outputFileTracingIncludes: {
    "/bon-de-commande/*": ["./src/lib/pdf/fonts/*.ttf"],
    "/admin/**": ["./src/lib/pdf/fonts/*.ttf"],
  },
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
