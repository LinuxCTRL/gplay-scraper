/**
 * Example: search the Play Store for apps.
 *
 * Run with: bun examples/search.ts
 */

import { search } from "../src/index";

const apps = await search("fitness tracker", { count: 10 });
console.log(`Top ${apps.length} results for "fitness tracker":\n`);
for (const [i, app] of apps.entries()) {
  console.log(`${i + 1}. ${app.title} (${app.appId})`);
  console.log(`   ${app.developer} · ${app.genre} · ${app.installs} installs`);
  console.log(`   ★ ${app.scoreText} · ${app.free ? "Free" : `${app.price} ${app.currency}`}`);
}

// Featured "exact match" card for app-name queries:
const featured = await search("whatsapp");
console.log(`\nFirst result for "whatsapp": ${featured[0]!.appId} (${featured[0]!.title})`);
console.log(`Total: ${featured.length} results`);

// First result as JSON:
console.log(`\n${JSON.stringify(featured[0], null, 2)}`);
