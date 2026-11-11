/**
 * Text utilities: HTML unescaping and tag stripping.
 * Ported from upstream `utils/helpers.py` (`unescape_text`).
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  hellip: "\u2026",
  ndash: "\u2013",
  mdash: "\u2014",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
};

/**
 * Decodes numeric and common named HTML entities.
 * Unknown entities are left untouched.
 */
export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, code: string) => {
    try {
      if (code.startsWith("#x") || code.startsWith("#X")) {
        return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
      }
      if (code.startsWith("#")) {
        return String.fromCodePoint(Number.parseInt(code.slice(1), 10));
      }
      return NAMED_ENTITIES[code] ?? match;
    } catch {
      return match;
    }
  });
}

/**
 * Strips HTML markup and unescapes entities from Play Store text.
 *
 * - `<br>` variants become newlines,
 * - `<b>/<i>/<u>/<strong>/<em>` tags are removed,
 * - any remaining tags are removed,
 * - HTML entities are decoded,
 * - leading/trailing whitespace is trimmed.
 */
export function unescapeText(s: string | null | undefined): string | undefined {
  if (s == null) return undefined;

  const withoutMarkup = s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:b|i|u|strong|em)>/gi, "")
    .replace(/<[^>]+>/g, "");

  return decodeHtmlEntities(withoutMarkup).trim();
}
