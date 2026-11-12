import { defineConfig } from "tsup";

/**
 * Build configuration: bundles the library into a single Node-compatible ESM
 * entry (`dist/index.js`) plus a flattened declaration file
 * (`dist/index.d.ts`). Bun can consume the TypeScript sources directly during
 * development; published consumers get plain JavaScript.
 */
export default defineConfig({
  entry: ["src/index.ts"],
  outDir: "dist",
  format: ["esm"],
  platform: "node",
  target: "node18",
  dts: true,
  sourcemap: true,
  clean: true,
  treeshake: true,
});
