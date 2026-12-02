import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Self-hosted builds (Docker, the server this app also runs on — see
  // docker-compose.yml) need the standalone output to run `node server.js`
  // on their own. Vercel traces and bundles each function itself and
  // expects the ordinary build output; standalone mode changes where Next
  // writes its artifacts and breaks Vercel's own post-build step (ENOENT
  // on next-server.js.nft.json) — so it's skipped there. Vercel sets this
  // env var on every build.
  ...(process.env.VERCEL ? {} : { output: "standalone" as const }),
};

export default nextConfig;
