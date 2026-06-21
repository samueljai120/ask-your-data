import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite ships WASM + a data file. Keep it as an external server package so
  // Next doesn't try to bundle the WASM (which breaks instantiation in Vercel's
  // serverless runtime), and trace the .wasm/.data files into the function
  // bundle so they exist at runtime.
  serverExternalPackages: ["@electric-sql/pglite"],
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/@electric-sql/pglite/dist/pglite.wasm",
      "./node_modules/@electric-sql/pglite/dist/pglite.data",
      "./node_modules/@electric-sql/pglite/dist/initdb.wasm",
    ],
  },
};

export default nextConfig;
