/**
 * Public `list()` method: fetches a Play Store top chart.
 * Ported from upstream `ListMethods.list_analyze` + `ListScraper`.
 *
 * Charts are served by the `vyAe2` batchexecute RPC. Upstream sends a fixed
 * filter payload containing only three variable slots — page size, cluster
 * name (`topselling_free`/`topselling_paid`/`topgrossing`) and category — so
 * the payload template below is kept verbatim (live-verified 2026-11).
 */

import { COLLECTION_CLUSTERS, DEFAULTS } from "../config";
import { InvalidInputError, ListNotFoundError } from "../errors";
import type { Collection, LocaleOptions } from "../types/common";
import type { ListApp } from "../types/list";
import {
  batchexecuteUrl,
  buildBatchexecuteBody,
  parseBatchexecuteResponse,
} from "../core/batchexecute";
import { buildListPayload, LIST_RPC_ID } from "../core/list-payload";
import { parseListPayload } from "../core/parser/list-parser";
import { normalizeCountry, normalizeLang } from "../utils/lang-country";
import { isHttpStatus, resolveChain, type MethodBaseOptions } from "./shared";

/** Options for {@link list}. */
export interface ListOptions extends LocaleOptions, MethodBaseOptions {
  /**
   * Store category token, e.g. `"APPLICATION"` (all apps), `"GAME"`,
   * `"SOCIAL"`. Case-insensitive.
   * @default "APPLICATION"
   */
  category?: string;
  /** Maximum number of apps. Defaults to 100. */
  count?: number;
}

/**
 * Fetches a Google Play top chart.
 *
 * @param collection Chart to fetch: `"TOP_FREE"` (default), `"TOP_PAID"` or
 *   `"TOP_GROSSING"`.
 * @param options Category, app count, locale and HTTP client overrides.
 * @returns Chart entries, up to `options.count`; the RPC serves one batch
 *   capped at ~200 apps.
 *
 * @throws InvalidInputError for an unknown collection, empty/malformed
 *   category, invalid count or malformed locale codes.
 * @throws ListNotFoundError when the collection/category chart has no data
 *   for this locale (HTTP 404 or an empty RPC payload).
 * @throws DataParsingError when the response is not a batchexecute payload.
 * @throws NetworkError when the request ultimately fails.
 */
export async function list(
  collection: Collection = DEFAULTS.listCollection,
  options: ListOptions = {},
): Promise<ListApp[]> {
  if (!(collection in COLLECTION_CLUSTERS)) {
    throw new InvalidInputError(
      `collection must be one of ${Object.keys(COLLECTION_CLUSTERS).join(", ")}, got ${JSON.stringify(collection)}`,
    );
  }
  const cluster = COLLECTION_CLUSTERS[collection];

  const rawCategory = options.category ?? DEFAULTS.listCategory;
  if (typeof rawCategory !== "string" || rawCategory.trim() === "") {
    throw new InvalidInputError("category must be a non-empty string");
  }
  const category = rawCategory.trim().toUpperCase();
  if (!/^[A-Z0-9_]+$/.test(category)) {
    throw new InvalidInputError(
      `category must contain only letters, digits and underscores, got ${JSON.stringify(rawCategory)}`,
    );
  }

  const count = options.count ?? DEFAULTS.listCount;
  if (!Number.isInteger(count) || count <= 0) {
    throw new InvalidInputError(`count must be a positive integer, got ${count}`);
  }

  const lang = normalizeLang(options.lang);
  const country = normalizeCountry(options.country);
  const chain = resolveChain(options.httpClient);

  const url = batchexecuteUrl({ rpcIds: LIST_RPC_ID, sourcePath: "/store/apps", lang, country });
  const body = buildBatchexecuteBody(LIST_RPC_ID, buildListPayload(cluster, category, count));

  let responseBody: string;
  try {
    const response = await chain.post(url, body, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
    responseBody = response.body;
  } catch (error) {
    if (isHttpStatus(error, 404)) throw new ListNotFoundError(collection, category, { cause: error });
    throw error;
  }

  const payload = parseBatchexecuteResponse(responseBody).find((entry) => entry.rpcId === LIST_RPC_ID)
    ?.payload;
  if (payload === null || payload === undefined) {
    throw new ListNotFoundError(collection, category);
  }

  return parseListPayload(payload).slice(0, count);
}
