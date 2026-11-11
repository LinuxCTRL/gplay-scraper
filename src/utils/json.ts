/**
 * JSON repair utilities for Play Store payloads.
 *
 * The `AF_initDataCallback` scripts embedded in Play Store pages contain
 * JS object literals, not JSON: unquoted keys, single-quoted strings,
 * `undefined`, `NaN`, functions, … These helpers repair such strings into
 * parseable JSON. Ported from upstream `utils/helpers.py`
 * (`clean_json_string` / `alternative_json_clean`).
 */

import { DataParsingError } from "../errors";

/**
 * Repairs a JS object literal into (hopefully) parseable JSON.
 *
 * Translations (kept faithful to upstream):
 * - removes `sideChannel: {}` entries (must run before key quoting),
 * - quotes unquoted object keys,
 * - replaces inline functions and `undefined` with `null`,
 * - converts single-quoted strings to double-quoted,
 * - inserts missing commas between adjacent arrays/objects (`][` → `],[`),
 * - removes trailing/duplicate commas,
 * - quotes price-like values (`: $1.99`) and numeric `version` values.
 */
export function cleanJsonString(jsonStr: string): string {
  let s = jsonStr;

  // Must run before key quoting, otherwise `sideChannel` gets quoted first.
  s = s.replace(/,\s*sideChannel:\s*\{\}/g, "");

  // Quote unquoted keys: `{key:` → `{"key":`
  s = s.replace(/([{,]\s*)([a-zA-Z_$][a-zA-Z0-9_$]*)\s*:/g, (_m, prefix: string, key: string) => `${prefix}"${key}":`);

  s = s.replace(/\bfunction\s*\([^)]*\)\s*\{[^}]*\}/g, "null");
  s = s.replace(/\bundefined\b/g, "null");
  // Python's json.loads tolerates these; JSON.parse does not.
  s = s.replace(/\bNaN\b/g, "null");
  s = s.replace(/-?\bInfinity\b/g, "null");

  // Single-quoted string values → double-quoted.
  s = s.replace(/:\s*'([^']*)'/g, (_m, value: string) => `: "${value}"`);

  // Adjacent brackets without a comma are invalid JSON — insert one.
  // Covers all four combinations: ][  ]{  }[  }{
  s = s.replace(/(\])\s*(\[)/g, "$1,$2");
  s = s.replace(/(\])\s*(\{)/g, "$1,$2");
  s = s.replace(/(\})\s*(\[)/g, "$1,$2");
  s = s.replace(/(\})\s*(\{)/g, "$1,$2");

  // Trailing and duplicate commas.
  s = s.replace(/,(\s*[}\]])/g, "$1");
  s = s.replace(/,,+/g, ",");

  // Bare price values like `: $1.99` must become strings.
  s = s.replace(/:\s*\$([0-9.]+)/g, (_m, price: string) => `: "$${price}"`);

  // Numeric `version` values must become strings.
  s = s.replace(/"version"\s*:\s*([0-9.]+)(?=\s*[,}])/g, (_m, version: string) => `"version": "${version}"`);

  return s;
}

/**
 * Fallback repair strategy: locate the `data:` array in the raw string with
 * bracket matching (string-literal aware) and re-wrap it as a standard
 * `ds:5` JSON envelope.
 */
export function alternativeJsonClean(jsonStr: string): string {
  const dataStart = jsonStr.indexOf("data:");
  if (dataStart !== -1) {
    const bracketStart = jsonStr.indexOf("[", dataStart);
    if (bracketStart !== -1) {
      const dataEnd = matchBracket(jsonStr, bracketStart);
      if (dataEnd !== -1) {
        const data = jsonStr.slice(bracketStart, dataEnd + 1);
        try {
          const parsed = JSON.parse(data) as unknown;
          return JSON.stringify({ key: "ds:5", hash: "13", data: parsed });
        } catch {
          // fall through to basic cleaning
        }
      }
    }
  }
  return cleanJsonString(jsonStr.replace(/\bNaN\b/g, "null"));
}

/**
 * Finds the index of the `]` matching the `[` at `start`, skipping string
 * literals and escape sequences. Returns -1 when unbalanced.
 */
function matchBracket(source: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let pos = start; pos < source.length; pos++) {
    const ch = source[pos];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) return pos;
    }
  }
  return -1;
}

/**
 * Repairs and parses an `AF_initDataCallback` object literal into its
 * dataset, unwrapping the `{ key, hash, data }` envelope.
 *
 * Two-tier strategy (upstream `parse_app_data` & friends):
 * 1. `cleanJsonString` — handles most pages,
 * 2. `alternativeJsonClean` — bracket-matched `data:` extraction, required
 *    whenever regex-based key quoting corrupts fragments inside string
 *    values (e.g. ds:3 descriptions containing `", word:"`-shaped text).
 *
 * @param raw Object literal extracted by `extractInitDataCallback`.
 * @param datasetLabel Error-message label, e.g. `"app dataset"`.
 * @throws DataParsingError when both strategies fail.
 */
export function parseInitDataPayload(raw: string, datasetLabel: string): unknown {
  try {
    const parsed = JSON.parse(cleanJsonString(raw)) as { data?: unknown };
    return parsed.data ?? parsed;
  } catch (primaryError) {
    try {
      const repaired = JSON.parse(alternativeJsonClean(raw)) as { data?: unknown };
      return repaired.data ?? repaired;
    } catch {
      throw new DataParsingError(`Failed to parse ${datasetLabel}: ${(primaryError as Error).message}`);
    }
  }
}
