/**
 * Example: fetch search suggestions (autocomplete) for Play Store terms.
 *
 * Run with: bun examples/suggest.ts
 */

import { suggest, suggestNested } from "../src/index";

const suggestions = await suggest("fitness");
console.log(`Suggestions for "fitness" (${suggestions.length}):`);
console.log(suggestions.map((term) => `  • ${term}`).join("\n"));

// Count and locale are configurable:
const french = await suggest("muscu", { count: 3, lang: "fr", country: "fr" });
console.log(`\nSuggestions for "muscu" (fr, 3): ${french.join(" | ")}`);

// Nested suggestions: suggestions for each suggestion (keyword research).
const nested = await suggestNested("fitness", { count: 3 });
console.log(`\nNested suggestions for "fitness":`);
for (const [term, subTerms] of Object.entries(nested)) {
  console.log(`  ${term} → ${subTerms.join(", ")}`);
}

// First level as JSON:
console.log(`\n${JSON.stringify(suggestions, null, 2)}`);
