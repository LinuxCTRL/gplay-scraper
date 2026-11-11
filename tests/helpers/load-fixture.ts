/**
 * Test helper: loads gzip-compressed fixtures recorded from the live Play
 * Store by `scripts/record-fixtures.ts`.
 */

import { gunzipSync } from "node:zlib";

/** Loads a fixture from `tests/fixtures/` and decompresses it. */
export async function loadFixture(name: string): Promise<string> {
  const bytes = Bun.file(`${import.meta.dir}/../fixtures/${name}`);
  return gunzipSync(Buffer.from(await bytes.arrayBuffer())).toString("utf-8");
}
