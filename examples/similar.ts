/**
 * Example: find apps similar to a Play Store app.
 *
 * Run with: bun examples/similar.ts
 */

import { similar } from "../src/index";

const apps = await similar("com.whatsapp", { count: 10 });

console.log(`${apps.length} apps similar to WhatsApp:`);
for (const app of apps) {
  console.log(`  • ${app.title} — ${app.developer} (${app.appId})`);
}

console.log(`\nFirst card:\n${JSON.stringify(apps[0], null, 2)}`);
