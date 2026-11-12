/**
 * Records live Play Store fixtures for offline parser tests.
 *
 * Usage: bun run scripts/record-fixtures.ts
 *
 * Saves into tests/fixtures/ (gzip-compressed to keep the repo small):
 * - app.html.gz              — app details page for com.whatsapp (en/US)
 * - search.html.gz           — search page for "fitness tracker" (en/US)
 * - reviews.txt.gz           — raw batchexecute reviews response (oCPfdb)
 * - suggest.txt.gz           — raw batchexecute suggest response (IJ4APc)
 * - developer-numeric.html.gz — /store/apps/dev page for Google LLC's numeric
 *                              id 5700313618786177705 (apps at ds:3 [0,1,0,21,0])
 * - developer-string.html.gz — /store/apps/developer page for "Google LLC"
 *                              (apps at ds:3 [0,1,0,22,0])
 * - similar.html.gz          — similar-apps cluster page linked from the
 *                              com.whatsapp details page (ds:3 [0,1,0,21,0])
 * - list-free.txt.gz         — vyAe2 top-chart response (TOP_FREE/APPLICATION,
 *                              5 apps, list at payload [0,1,0,28,0])
 * - list-paid.txt.gz         — vyAe2 top-chart response (TOP_PAID/GAME,
 *                              3 apps — carries a micros price)
 */

import { gzipSync } from "node:zlib";
import { HttpClientChain } from "../src/http/chain";
import { PLAY_STORE_BASE_URL } from "../src/config";
import { extractClusterPath } from "../src/core/parser/cluster-parser";
import { buildBatchexecuteBody } from "../src/core/batchexecute";
import { buildListPayload, LIST_RPC_ID } from "../src/core/list-payload";

const APP_ID = "com.whatsapp";
const LANG = "en";
const COUNTRY = "us";
const FIXTURES_DIR = `${import.meta.dir}/../tests/fixtures`;

const chain = new HttpClientChain({
  rateLimitDelayMs: 500,
  retries: 2,
  timeoutMs: 30_000,
});

/** Builds an `f.req` form body for a batchexecute RPC. */
function freqBody(rpcId: string, payload: string, extras?: (string | null)[]): string {
  const envelope = [[ [rpcId, payload, ...(extras ?? [])] ]];
  return `f.req=${encodeURIComponent(JSON.stringify(envelope))}`;
}

async function save(name: string, content: string): Promise<void> {
  const bytes = gzipSync(Buffer.from(content, "utf-8"));
  await Bun.write(`${FIXTURES_DIR}/${name}`, bytes);
  console.log(`✓ ${name} — ${(content.length / 1024).toFixed(0)} KB raw, ${(bytes.length / 1024).toFixed(0)} KB gzipped`);
}

async function run(): Promise<void> {
  console.log("Recording live Play Store fixtures…\n");

  // 1. App details page (HTML with AF_initDataCallback ds:5)
  const appResponse = await chain.get(
    `${PLAY_STORE_BASE_URL}/store/apps/details?id=${APP_ID}&hl=${LANG}&gl=${COUNTRY}`,
  );
  if (!appResponse.body.includes("ds:5")) throw new Error("app page has no ds:5 payload");
  await save("app.html.gz", appResponse.body);

  // 2. Search page (HTML with AF_initDataCallback ds:1)
  // Note: upstream used /work/search, which now redirects to an unrelated
  // enterprise community page; the modern equivalent is /store/search?c=apps.
  const searchResponse = await chain.get(
    `${PLAY_STORE_BASE_URL}/store/search?q=${encodeURIComponent("fitness tracker")}&c=apps&hl=${LANG}&gl=${COUNTRY}`,
  );
  if (!searchResponse.body.includes("ds:1")) throw new Error("search page has no ds:1 payload");
  await save("search.html.gz", searchResponse.body);

  // 3. Reviews batchexecute (oCPfdb, NEWEST sort, batch of 50)
  const reviewsPayload = `[null,[2,2,[50],null,[null,null,null,null,null,null,null,null,null]],["${APP_ID}",7]]`;
  const reviewsResponse = await chain.post(
    `${PLAY_STORE_BASE_URL}/_/PlayStoreUi/data/batchexecute?hl=${LANG}&gl=${COUNTRY}`,
    freqBody("oCPfdb", reviewsPayload, [null, "generic"]),
  );
  if (!reviewsResponse.body.includes("oCPfdb")) throw new Error("reviews response looks wrong");
  await save("reviews.txt.gz", reviewsResponse.body);

  // 4. Suggest batchexecute (IJ4APc)
  const suggestPayload = `[[null,["fitness"],[10],[2],4]]`;
  const suggestResponse = await chain.post(
    `${PLAY_STORE_BASE_URL}/_/PlayStoreUi/data/batchexecute?rpcids=IJ4APc&f.sid=-697906427155521722&bl=boq_playuiserver_20190903.08_p0&hl=${LANG}&gl=${COUNTRY}&authuser&soc-app=121&soc-platform=1&soc-device=1&_reqid=1065213`,
    freqBody("IJ4APc", suggestPayload),
  );
  await save("suggest.txt.gz", suggestResponse.body);

  // 5. Developer portfolio pages (ds:3). Google LLC owns both id shapes:
  //    numeric (served by /store/apps/dev) and string (by /store/apps/developer).
  const devNumeric = await chain.get(
    `${PLAY_STORE_BASE_URL}/store/apps/dev?id=5700313618786177705&hl=${LANG}&gl=${COUNTRY}`,
  );
  if (!devNumeric.body.includes("ds:3")) throw new Error("numeric developer page has no ds:3 payload");
  await save("developer-numeric.html.gz", devNumeric.body);

  const devString = await chain.get(
    // Raw `+` in the id (form-decoded to a space server-side): the store
    // answers the %2B-encoded variant with 404 — see developer()'s docs.
    `${PLAY_STORE_BASE_URL}/store/apps/developer?id=Google+LLC&hl=${LANG}&gl=${COUNTRY}`,
  );
  if (!devString.body.includes("ds:3")) throw new Error("string developer page has no ds:3 payload");
  await save("developer-string.html.gz", devString.body);

  // 6. Similar-apps cluster (ds:3). The app page embeds the cluster href;
  //    fetching it yields the related-app cards.
  const clusterPath = extractClusterPath(appResponse.body);
  if (clusterPath === undefined) throw new Error("app page has no similar-apps cluster link");
  const similarResponse = await chain.get(
    `${PLAY_STORE_BASE_URL}${clusterPath}&hl=${LANG}&gl=${COUNTRY}`,
  );
  if (!similarResponse.body.includes("ds:3")) throw new Error("similar cluster page has no ds:3 payload");
  await save("similar.html.gz", similarResponse.body);

  // 7. Top charts (vyAe2). Requests reuse the library's payload builder, so
  //    the fixtures pin the exact payload shape the method sends.
  const listUrl = `${PLAY_STORE_BASE_URL}/_/PlayStoreUi/data/batchexecute?rpcids=${LIST_RPC_ID}&source-path=%2Fstore%2Fapps&hl=${LANG}&gl=${COUNTRY}`;
  const recordList = async (name: string, cluster: string, category: string, count: number) => {
    const response = await chain.post(listUrl, buildBatchexecuteBody(LIST_RPC_ID, buildListPayload(cluster, category, count)), {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
    if (!response.body.includes(LIST_RPC_ID)) throw new Error(`${name}: response looks wrong`);
    await save(name, response.body);
  };
  await recordList("list-free.txt.gz", "topselling_free", "APPLICATION", 5);
  await recordList("list-paid.txt.gz", "topselling_paid", "GAME", 3);

  console.log("\nDone. Fixtures recorded against the live Play Store.");
}

run().catch((error: unknown) => {
  console.error("Failed to record fixtures:", error);
  process.exit(1);
});
