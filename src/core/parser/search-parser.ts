/**
 * Search result parser: raw `ds:4` object literal → `SearchApp[]`.
 *
 * The modern `/store/search` page embeds results in the `ds:4` dataset:
 *
 * - result sections at `data[0][1]` — usually one, two for queries that
 *   trigger a featured "exact match" card,
 * - regular result cards at `section[22][0]` (entry → card payload at
 *   `[0]`: appId `[0][0]`, title `[3]`, score `[4]`, icon `[1][3][2]`,
 *   price `[8][1][0]`, url `[10][4][2]`, summary `[13][1]`,
 *   developer `[14]`, installs `[15]`),
 * - a featured card at `section[23]` with a full-app-details layout
 *   (title `[16,2,0,0]`, url `[17,0,0,4,2]`, …),
 * - a pagination token at `section[22][1][3][1]` (as on similar/list
 *   pages) or `data[0][3][1]`.
 *
 * Paginated `qnKhOb` responses reuse the card shape with results at
 * `inner[0][0][0]` and the next token at `inner[0][0][7][1]`.
 */

import { alternativeJsonClean, cleanJsonString } from "../../utils/json";
import { nestedLookup } from "../../utils/nested";
import { unescapeText } from "../../utils/text";
import { PLAY_STORE_BASE_URL } from "../../config";
import { DataParsingError } from "../../errors";
import type { SearchApp } from "../../types/search";

/** A parsed search dataset: result cards plus the continuation token. */
export interface SearchDataset {
  apps: SearchApp[];
  token?: string;
}

/** Repairs and parses the `ds:4` object literal; throws when hopeless. */
export function parseDs4Payload(ds4Raw: string): unknown {
  try {
    const parsed = JSON.parse(cleanJsonString(ds4Raw)) as { data?: unknown };
    return parsed.data ?? parsed;
  } catch (primaryError) {
    try {
      const repaired = JSON.parse(alternativeJsonClean(ds4Raw)) as { data?: unknown };
      return repaired.data ?? repaired;
    } catch {
      throw new DataParsingError(`Failed to parse search dataset: ${(primaryError as Error).message}`);
    }
  }
}

/** App id from a Play Store details URL path or absolute URL. */
function appIdFromUrl(url: string | undefined): string | undefined {
  if (typeof url !== "string" || !url.includes("details?id=")) return undefined;
  const id = url.slice(url.indexOf("details?id=") + "details?id=".length);
  return id.split("&")[0] || undefined;
}

/** Absolute Play Store URL for a card-relative details path. */
function absoluteUrl(path: string | undefined): string | undefined {
  if (typeof path !== "string" || path.length === 0) return undefined;
  return path.startsWith("http") ? path : `${PLAY_STORE_BASE_URL}${path}`;
}

/** Price in major units from micros. */
function microsToPrice(micros: unknown): number | undefined {
  return typeof micros === "number" ? micros / 1_000_000 : undefined;
}

/**
 * Parses a regular result card (the payload at `card[0]` of each entry).
 */
export function parseSearchCard(card: unknown): SearchApp | undefined {
  const appId = nestedLookup(card, [0, 0]);
  if (typeof appId !== "string") return undefined;

  const summary = nestedLookup(card, [13, 1]);
  const score = nestedLookup(card, [4, 1]);
  const price = microsToPrice(nestedLookup(card, [8, 1, 0, 0]));

  return {
    appId,
    title: nestedLookup(card, [3]) as string | undefined,
    summary: typeof summary === "string" ? unescapeText(summary) : undefined,
    developer: nestedLookup(card, [14]) as string | undefined,
    icon: nestedLookup(card, [1, 3, 2]) as string | undefined,
    url: absoluteUrl(nestedLookup(card, [10, 4, 2]) as string | undefined) as string,
    scoreText: nestedLookup(card, [4, 0]) as string | undefined,
    score: typeof score === "number" ? score : undefined,
    price,
    currency: nestedLookup(card, [8, 1, 0, 1]) as string | undefined,
    free: price === 0,
    genre: nestedLookup(card, [5]) as string | undefined,
    installs: nestedLookup(card, [15]) as string | undefined,
  };
}

/**
 * Parses the featured "exact match" card at `section[23]`, which embeds a
 * full app-details layout at different indices. The app id is not exposed
 * directly, so it is recovered from the details URL.
 */
export function parseExactMatchCard(card: unknown): SearchApp | undefined {
  const url = nestedLookup(card, [17, 0, 0, 4, 2]);
  const appId = appIdFromUrl(absoluteUrl(url as string | undefined));
  if (appId === undefined) return undefined;

  const summary = nestedLookup(card, [16, 2, 73, 0, 1]);
  const score = nestedLookup(card, [16, 2, 51, 0, 1]);
  const price = microsToPrice(nestedLookup(card, [17, 0, 2, 0, 1, 0, 0]));

  return {
    appId,
    title: nestedLookup(card, [16, 2, 0, 0]) as string | undefined,
    summary: typeof summary === "string" ? unescapeText(summary) : undefined,
    developer: nestedLookup(card, [16, 2, 68, 0]) as string | undefined,
    icon: nestedLookup(card, [16, 2, 95, 0, 3, 2]) as string | undefined,
    url: absoluteUrl(url as string | undefined) as string,
    scoreText: nestedLookup(card, [16, 2, 51, 0, 0]) as string | undefined,
    score: typeof score === "number" ? score : undefined,
    price,
    currency: nestedLookup(card, [17, 0, 2, 0, 1, 0, 1]) as string | undefined,
    free: price === 0,
  };
}

/**
 * Parses a full `ds:4` dataset: result sections, featured cards and the
 * pagination token.
 */
export function parseSearchDataset(ds4Raw: string): SearchDataset {
  const data = parseDs4Payload(ds4Raw);

  const sections = (nestedLookup(data, [0, 1]) ?? []) as unknown[];
  const apps: SearchApp[] = [];
  let token: string | undefined;

  for (const section of sections) {
    if (!Array.isArray(section)) continue;

    // Regular result list: section[22] = [cards, tail].
    const list = nestedLookup(section, [22, 0]);
    if (Array.isArray(list)) {
      for (const entry of list) {
        const card = parseSearchCard(Array.isArray(entry) ? entry[0] : undefined);
        if (card) apps.push(card);
      }
      // Pagination token at the list tail (as on similar/list pages).
      const tailToken = nestedLookup(section, [22, 1, 3, 1]);
      if (typeof tailToken === "string") token ??= tailToken;
    }

    // Featured "exact match" card, prepended when not already listed.
    const featured = section.length > 23 ? section[23] : undefined;
    const featuredApp = Array.isArray(featured) ? parseExactMatchCard(featured) : undefined;
    if (featuredApp && !apps.some((a) => a.appId === featuredApp.appId)) {
      apps.unshift(featuredApp);
    }
  }

  // Fallback token location on the modern page: data[0][3] = [null, token].
  const pageToken = nestedLookup(data, [0, 3, 1]);
  if (token === undefined && typeof pageToken === "string") token = pageToken;

  return { apps, token };
}

/**
 * Parses a paginated `qnKhOb` response payload: results at `inner[0][0][0]`
 * (same card shape) and the next token at `inner[0][0][7][1]`.
 * Returns `undefined` when the payload carries no results.
 */
export function parseSearchContinuation(payload: unknown): SearchDataset | undefined {
  if (!Array.isArray(payload)) return undefined;

  const list = nestedLookup(payload, [0, 0, 0]);
  if (!Array.isArray(list) || list.length === 0) return undefined;

  const apps: SearchApp[] = [];
  for (const entry of list) {
    const card = parseSearchCard(Array.isArray(entry) ? entry[0] : undefined);
    if (card) apps.push(card);
  }

  const token = nestedLookup(payload, [0, 0, 7, 1]);
  return { apps, token: typeof token === "string" ? token : undefined };
}
