/**
 * Public `search()` method: fetches Play Store search results.
 * Ported from upstream `SearchMethods` + `SearchScraper`, adapted to the
 * modern `/store/search` page (upstream's `/work/search` endpoint is dead).
 */

import { DEFAULTS, ENDPOINTS } from "../config";
import { DataParsingError, InvalidInputError } from "../errors";
import type { SearchApp, SearchPrice } from "../types/search";
import type { LocaleOptions } from "../types/common";
import { extractInitDataCallback } from "../utils/init-data";
import { normalizeCountry, normalizeLang } from "../utils/lang-country";
import { buildBatchexecuteBody, batchexecuteUrl, parseBatchexecuteResponse } from "../core/batchexecute";
import {
  parseSearchContinuation,
  parseSearchDataset,
  type SearchDataset,
} from "../core/parser/search-parser";
import { buildUrl, resolveChain, type MethodBaseOptions } from "./shared";
import type { HttpClientChain } from "../http/chain";

/** Options for {@link search}. */
export interface SearchOptions extends LocaleOptions, MethodBaseOptions {
  /** Maximum number of results. Defaults to 100. */
  count?: number;
  /** Price filter. Defaults to all results. */
  price?: SearchPrice;
}

/** Numeric price filter codes accepted by the search page. */
const PRICE_FILTER_IDS: Record<SearchPrice, number> = {
  all: 0,
  free: 1,
  paid: 2,
};

/**
 * Searches the Play Store for apps.
 *
 * @param query Search term.
 * @param options Result count, price filter, locale and HTTP client overrides.
 * @returns Matching apps, up to `options.count`.
 *
 * @remarks The modern search page serves ~24 results per page; `count`
 * values beyond that attempt continuation via the `qnKhOb` batchexecute
 * RPC, which currently returns nothing — fewer results are returned
 * rather than failing (matching the de facto behavior of the ecosystem's
 * reference implementations).
 *
 * @throws InvalidInputError for empty queries or non-positive counts.
 * @throws DataParsingError when the search page cannot be parsed.
 * @throws NetworkError when the request ultimately fails.
 */
export async function search(query: string, options: SearchOptions = {}): Promise<SearchApp[]> {
  if (typeof query !== "string" || query.trim() === "") {
    throw new InvalidInputError("query must be a non-empty string");
  }
  const count = options.count ?? DEFAULTS.searchCount;
  if (!Number.isInteger(count) || count <= 0) {
    throw new InvalidInputError(`count must be a positive integer, got ${count}`);
  }

  const lang = normalizeLang(options.lang);
  const country = normalizeCountry(options.country);
  const chain = resolveChain(options.httpClient);

  // 1. First page: /store/search?q=…&c=apps (HTML).
  const url = buildUrl(ENDPOINTS.search, {
    q: query,
    c: "apps",
    hl: lang,
    gl: country,
    price: options.price === undefined ? undefined : PRICE_FILTER_IDS[options.price],
  });
  const html = (await chain.get(url)).body;

  const ds4Raw = extractInitDataCallback(html, "ds:4");
  if (ds4Raw === undefined) {
    throw new DataParsingError(`Could not find ds:4 data for query "${query}"`);
  }
  const dataset: SearchDataset = parseSearchDataset(ds4Raw);
  const apps = [...dataset.apps];

  // 2. Continuation via the qnKhOb batchexecute RPC until count is reached.
  //    Best-effort: the RPC currently returns an empty payload, so the loop
  //    exits after the first attempt and the first page is returned.
  let token = dataset.token;
  while (apps.length < count && token !== undefined) {
    const needed = Math.min(DEFAULTS.reviewsBatchSize * 2, count - apps.length);
    const payload = [
      null,
      [[10, [10, needed]], true, null, SEARCH_FIELD_IDS],
      null,
      token,
    ];
    const body = await chain.post(
      batchexecuteUrl({ rpcIds: "qnKhOb", sourcePath: ENDPOINTS.search, lang, country }),
      buildBatchexecuteBody("qnKhOb", JSON.stringify(payload)),
      { headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" } },
    );

    let continuation: SearchDataset | undefined;
    try {
      const entries = parseBatchexecuteResponse(body.body);
      continuation = parseSearchContinuation(entries.find((e) => e.rpcId === "qnKhOb")?.payload);
    } catch {
      break;
    }
    if (continuation === undefined || continuation.apps.length === 0) break;

    apps.push(...continuation.apps);
    token = continuation.token;
  }

  return apps.slice(0, count);
}

/** Field ids requested by the legacy search RPC payload (upstream verbatim). */
const SEARCH_FIELD_IDS = [
  96, 27, 4, 8, 57, 30, 110, 79, 11, 16, 49, 1, 3, 9, 12, 104, 55, 56, 51, 10, 34, 77,
];
