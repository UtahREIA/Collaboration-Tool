import type { NextConfig } from "next";

const supabase = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const supabaseWs = supabase.replace(/^https:/, "wss:");

const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  // Next injects inline bootstrap scripts + our inline theme no-flash script; keep 'unsafe-inline'.
  "script-src 'self' 'unsafe-inline'",
  // Inline style attributes (Avatar sizing, etc.) + Tailwind.
  "style-src 'self' 'unsafe-inline'",
  // Avatars come from Supabase public storage; cropper previews use data:/blob:.
  `img-src 'self' data: blob: ${supabase}`.trim(),
  "font-src 'self'",
  // Supabase REST/Auth + Realtime (wss).
  `connect-src 'self' ${supabase} ${supabaseWs}`.trim(),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
