/**
 * Example: list the apps published by a Play Store developer.
 *
 * Run with: bun examples/developer.ts
 */

import { developer } from "../src/index";

// Numeric developer id (Google LLC).
const numeric = await developer("5700313618786177705");
console.log(`Numeric id → ${numeric.length} apps:`);
for (const app of numeric.slice(0, 5)) {
  console.log(`  • ${app.title} (${app.appId})`);
}

// String developer id, with a count cap and a different locale.
const named = await developer("Google LLC", { count: 3, lang: "fr", country: "fr" });
console.log(`\n"Google LLC" (fr, 3): ${named.map((app) => app.title).join(" | ")}`);

// A full card:
console.log(`\nFirst card:\n${JSON.stringify(numeric[0], null, 2)}`);
