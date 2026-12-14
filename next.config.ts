import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Product photos and the logo are served from Supabase Storage
const supabaseUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321");
const isLocalSupabase = ["127.0.0.1", "localhost"].includes(supabaseUrl.hostname);

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: supabaseUrl.protocol.replace(":", "") as "http" | "https",
        hostname: supabaseUrl.hostname,
        port: supabaseUrl.port,
        pathname: "/storage/v1/object/public/**",
      },
    ],
    // Only for a local Supabase during development
    dangerouslyAllowLocalIP: isLocalSupabase && process.env.NODE_ENV !== "production",
    formats: ["image/webp"],
  },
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
