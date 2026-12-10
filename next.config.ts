import type { NextConfig } from "next";
import { NOINDEX } from "./src/lib/site";

// Sent with every response. The content security policy only forbids framing; a full script policy
// would need nonces for Next's inline scripts and the analytics script, for little gain on a site
// with no sign-in or user input beyond the calculator.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

// A private copy (NOINDEX=1) also tells every crawler not to index or follow anything it reaches.
const HEADERS = NOINDEX ? [...SECURITY_HEADERS, { key: "X-Robots-Tag", value: "noindex, nofollow" }] : SECURITY_HEADERS;

const nextConfig: NextConfig = {
  headers: async () => [{ source: "/:path*", headers: HEADERS }],
};

export default nextConfig;
