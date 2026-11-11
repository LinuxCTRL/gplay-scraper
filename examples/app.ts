/**
 * Example: fetch full details for a Play Store app.
 *
 * Run with: bun examples/app.ts
 */

import { app } from "../src/index";

const info = await app("com.whatsapp");
console.log(`App:        ${info.title}`);
console.log(`Developer: ${info.developer} (${info.publisherCountry})`);
console.log(`Genre:      ${info.genre}`);
console.log(`Installs:   ${info.installs} (~${info.dailyInstalls}/day)`);
console.log(`Rating:     ${info.score.toFixed(2)} from ${info.ratings.toLocaleString("en-US")} ratings`);
console.log(`Histogram:  ${info.histogram.join(" / ")}`);
console.log(`Screenshots: ${info.screenshots.length}`);
console.log(`Price:      ${info.free ? "Free" : `${info.price} ${info.currency}`}`);
console.log(`Updated:    ${info.lastUpdated}`);

// Locale, image size and HTTP client are all optional:
const localized = await app("com.whatsapp", { lang: "fr", country: "fr", assets: "LARGE" });
console.log(`\n(fr) Titre: ${localized.title}`);
console.log(`(fr) Résumé: ${localized.summary}`);

// Full data as JSON (all 65+ fields):
console.log(`\nFull AppInfo:\n${JSON.stringify(info, null, 2)}`);
