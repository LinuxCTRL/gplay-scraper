/**
 * Example: fetch Google Play top charts.
 *
 * Run with: bun examples/list.ts
 */

import { list } from "../src/index";

const free = await list("TOP_FREE", { category: "GAME", count: 10 });

console.log("Top 10 free games:");
for (const [index, app] of free.entries()) {
  console.log(`  ${index + 1}. ${app.title} — ${app.developer} (${app.installs}, ★ ${app.scoreText})`);
}

const paid = await list("TOP_PAID", { category: "GAME", count: 5 });

console.log("\nTop 5 paid games:");
for (const [index, app] of paid.entries()) {
  console.log(`  ${index + 1}. ${app.title} — ${app.price} ${app.currency}`);
}

console.log(`\nFirst card:\n${JSON.stringify(free[0], null, 2)}`);
