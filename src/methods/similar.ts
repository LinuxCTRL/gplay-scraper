/**
 * Public `similar()` method: finds apps related to a Play Store app.
 * Ported from upstream `SimilarMethods.similar_analyze` + `SimilarScraper`.
 *
 * The app details page embeds the href of a similar-apps cluster. Fetching
 * that `/store/apps/collection/cluster?gsr=…` URL yields one `ds:3` payload
 * with the related-app cards — the same card layout as developer pages.
 * Apps without a similar-apps section (and their locales) yield `[]`.
 */

import { ENDPOINTS, PLAY_STORE_BASE_URL, DEFAULTS } from "../config";
import {
  AppNotFoundError,
  ClusterNotFoundError,
  DataParsingError,
  InvalidInputError,
} from "../errors";
import type { SimilarApp } from "../types/cluster";
import type { LocaleOptions } from "../types/common";
import { extractInitDataCallback } from "../utils/init-data";
import { normalizeCountry, normalizeLang } from "../utils/lang-country";
import { extractClusterPath, parseSimilarApps } from "../core/parser/cluster-parser";
import { buildUrl, isHttpStatus, resolveChain, type MethodBaseOptions } from "./shared";

/** Options for {@link similar}. */
export interface SimilarOptions extends LocaleOptions, MethodBaseOptions {
  /** Maximum number of similar apps. Defaults to 100. */
  count?: number;
}

/**
 * Fetches apps similar to a Play Store app.
 *
 * @param appId Package id, e.g. `"com.whatsapp"`.
 * @param options App count, locale and HTTP client overrides.
 * @returns The similar-app cards, up to `options.count`; `[]` when the app
 *   page has no similar-apps cluster.
 *
 * @throws InvalidInputError for empty app ids, invalid counts or malformed
 *   locale codes.
 * @throws AppNotFoundError when the app does not exist (HTTP 404 on its
 *   details page).
 * @throws ClusterNotFoundError when the cluster page answers HTTP 404.
 * @throws DataParsingError when the cluster page has no parseable `ds:3`.
 * @throws NetworkError when a request ultimately fails.
 */
export async function similar(appId: string, options: SimilarOptions = {}): Promise<SimilarApp[]> {
  if (typeof appId !== "string" || appId.trim() === "") {
    throw new InvalidInputError("appId must be a non-empty string");
  }
  const count = options.count ?? DEFAULTS.similarCount;
  if (!Number.isInteger(count) || count <= 0) {
    throw new InvalidInputError(`count must be a positive integer, got ${count}`);
  }

  const lang = normalizeLang(options.lang);
  const country = normalizeCountry(options.country);
  const chain = resolveChain(options.httpClient);

  // 1. Fetch the app details page and locate its similar-apps cluster href.
  const appUrl = buildUrl(ENDPOINTS.appDetails, { id: appId, hl: lang, gl: country });
  let appHtml: string;
  try {
    appHtml = (await chain.get(appUrl)).body;
  } catch (error) {
    if (isHttpStatus(error, 404)) throw new AppNotFoundError(appId, { cause: error });
    throw error;
  }

  const clusterPath = extractClusterPath(appHtml);
  if (clusterPath === undefined) return [];

  // 2. Fetch the cluster page. The `gsr` token is passed through verbatim;
  //    re-encoding it (e.g. via URLSearchParams) would break the request.
  const clusterUrl = `${PLAY_STORE_BASE_URL}${clusterPath}&hl=${lang}&gl=${country}`;
  let clusterHtml: string;
  try {
    clusterHtml = (await chain.get(clusterUrl)).body;
  } catch (error) {
    if (isHttpStatus(error, 404)) throw new ClusterNotFoundError(clusterPath, { cause: error });
    throw error;
  }

  const ds3Raw = extractInitDataCallback(clusterHtml, "ds:3");
  if (ds3Raw === undefined) {
    throw new DataParsingError(`Could not find ds:3 data for similar apps of ${appId}`);
  }

  return parseSimilarApps(ds3Raw).slice(0, count);
}
