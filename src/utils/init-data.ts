/**
 * Extraction of `AF_initDataCallback` payloads from Play Store HTML.
 *
 * Play Store pages embed their data in `<script>AF_initDataCallback({key: 'ds:5', …});</script>`
 * calls. These are JS object literals, repaired separately by
 * {@link "src/utils/json"}. Ported from the regexes in upstream
 * `core/gplay_scraper.py` (app/developer/similar scrapers).
 */

/** Generic shape of every `AF_initDataCallback(...);` call. */
const ALL_CALLBACKS = /AF_initDataCallback\s*\(\s*(\{[\s\S]*?\})\s*\)\s*;/g;

/**
 * Extracts the raw object literal of the `AF_initDataCallback` call for
 * `dsKey` (e.g. `"ds:5"`, `"ds:3"`, `"ds:1"`), or `undefined` when absent.
 *
 * The anchored pattern is non-greedy up to the first `}` that is followed by
 * `);` — nested empty objects (`sideChannel: {}`) do not terminate the match
 * because they are not followed by `);`.
 */
export function extractInitDataCallback(html: string, dsKey: string): string | undefined {
  const anchored = new RegExp(
    `AF_initDataCallback\\s*\\(\\s*(\\{\\s*key:\\s*["']${escapeRegExp(dsKey)}["'][\\s\\S]*?\\})\\s*\\)\\s*;`,
  );
  const direct = anchored.exec(html)?.[1];
  if (direct) return direct;

  for (const match of html.matchAll(ALL_CALLBACKS)) {
    const candidate = match[1];
    if (candidate?.includes(`'${dsKey}'`) || candidate?.includes(`"${dsKey}"`)) {
      return candidate;
    }
  }
  return undefined;
}

/** Escapes regex metacharacters in a literal string. */
function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
