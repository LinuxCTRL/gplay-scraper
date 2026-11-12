/**
 * Top-chart list parser: decoded `vyAe2` payload → `ListApp[]`.
 * Ported from upstream `ListParser.parse_list_data` / `format_list_data`.
 *
 * Layout (live-verified 2026-11): the payload carries the chart entries at
 * `[0][1][0][28][0]`; each entry wraps the card tuple at index 0
 * (`[card, metadata, 0]`). {@link LIST_SPECS} paths are relative to the
 * entry, mirroring upstream. The RPC serves one batch capped at ~200 apps.
 */

import { ENDPOINTS, PLAY_STORE_BASE_URL } from "../../config";
import { extractSpec, LIST_SPECS } from "../element-specs";
import { nestedLookup } from "../../utils/nested";
import type { ListApp } from "../../types/list";

/** App-list path inside the decoded `vyAe2` payload (upstream verbatim). */
const APPS_PATH = [0, 1, 0, 28, 0] as const;

/** String value or `undefined` — never an empty or non-string slot. */
function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** Keeps only non-empty strings in a screenshot container. */
function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.length > 0)
    : [];
}

/**
 * Parses a decoded `vyAe2` payload into its chart apps.
 *
 * @param payload The RPC payload (already JSON-decoded from the response).
 * @returns Parsed chart entries; `[]` when the payload serves no app list.
 */
export function parseListPayload(payload: unknown): ListApp[] {
  const appsData = nestedLookup(payload, APPS_PATH);
  if (!Array.isArray(appsData)) return [];

  const apps: ListApp[] = [];
  for (const entry of appsData) {
    const appId = extractSpec(entry, LIST_SPECS.appId);
    const title = extractSpec(entry, LIST_SPECS.title);
    if (typeof appId !== "string" || appId.length === 0) continue;
    if (typeof title !== "string" || title.length === 0) continue;

    const score = extractSpec(entry, LIST_SPECS.score);
    const price = extractSpec(entry, LIST_SPECS.price);
    const url = extractSpec(entry, LIST_SPECS.url);

    apps.push({
      appId,
      title,
      description: asString(extractSpec(entry, LIST_SPECS.description)),
      icon: asString(extractSpec(entry, LIST_SPECS.icon)),
      screenshots: asStringArray(extractSpec(entry, LIST_SPECS.screenshots)),
      developer: asString(extractSpec(entry, LIST_SPECS.developer)),
      genre: asString(extractSpec(entry, LIST_SPECS.genre)),
      installs: asString(extractSpec(entry, LIST_SPECS.installs)),
      score: typeof score === "number" ? score : undefined,
      scoreText: asString(extractSpec(entry, LIST_SPECS.scoreText)),
      price: typeof price === "number" ? price : 0,
      currency: asString(extractSpec(entry, LIST_SPECS.currency)),
      free: extractSpec(entry, LIST_SPECS.free) === true,
      url: asString(url) ?? `${PLAY_STORE_BASE_URL}${ENDPOINTS.appDetails}?id=${appId}`,
    });
  }
  return apps;
}
