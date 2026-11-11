/**
 * Example: fetch user reviews for a Play Store app.
 *
 * Run with: bun examples/reviews.ts
 */

import { reviews } from "../src/index";

const result = await reviews("com.whatsapp", { count: 5 });
console.log(`Top ${result.length} reviews for WhatsApp (newest first):\n`);
for (const [i, review] of result.entries()) {
  console.log(`${i + 1}. ${review.userName} — ${"★".repeat(review.score ?? 0)} (${review.appVersion})`);
  console.log(`   ${review.content}`);
  console.log(`   👍 ${review.thumbsUpCount} · ${review.at}\n`);
}

// Sort orders and locales are configurable:
const topRated = await reviews("com.whatsapp", { count: 3, sort: "RATING", lang: "fr", country: "fr" });
console.log(`Top-rated (fr): ${topRated.map((r) => `${r.userName} (${r.score}★)`).join(", ")}`);

// First review as JSON:
console.log(`\n${JSON.stringify(result[0], null, 2)}`);
