/**
 * Public `developer()` method: fetches a developer's Play Store portfolio.
 * Ported from upstream `DeveloperMethods.developer_analyze` +
 * `DeveloperScraper`.
 *
 * Developer pages come in two flavors, selected by the id's shape: numeric
 * ids (e.g. `"5700313618786177705"`) are served by `/store/apps/dev`, string
 * ids (e.g. `"Google LLC"`) by `/store/apps/developer`. Each page carries
 * only the first batch of cards (10–20 apps); the embedded continuation
 * token is not followed (upstream parity), so `count` caps but cannot extend
 * what the page serves.
 */

import { DEFAULTS, ENDPOINTS, PLAY_STORE_BASE_URL } from "../config";
import { DataParsingError, DeveloperNotFoundError, InvalidInputError } from "../errors";
import type { LocaleOptions } from "../types/common";
import type { DeveloperApp } from "../types/cluster";
import { extractInitDataCallback } from "../utils/init-data";
import { normalizeCountry, normalizeLang } from "../utils/lang-country";
import { isNumericDevId, parseDeveloperApps } from "../core/parser/developer-parser";
import { isHttpStatus, resolveChain, type MethodBaseOptions } from "./shared";

/** Options for {@link developer}. */
export interface DeveloperOptions extends LocaleOptions, MethodBaseOptions {
  /** Maximum number of apps. Defaults to 100. */
  count?: number;
}

/**
 * Fetches the apps published by a Play Store developer.
 *
 * @param devId Developer id: numeric (`"5700313618786177705"`) or name
 *   (`"Google LLC"`, `"WhatsApp LLC"`).
 * @param options App count, locale and HTTP client overrides.
 * @returns The developer's app cards, up to `options.count`.
 *
 * @throws InvalidInputError for empty ids, invalid counts or malformed
 *   locale codes.
 * @throws DeveloperNotFoundError when the developer does not exist
 *   (HTTP 404).
 * @throws DataParsingError when the page cannot be parsed.
 * @throws NetworkError when the request ultimately fails.
 */
export async function developer(devId: string, options: DeveloperOptions = {}): Promise<DeveloperApp[]> {
  if (typeof devId !== "string" || devId.trim() === "") {
    throw new InvalidInputError("devId must be a non-empty string");
  }
  const count = options.count ?? DEFAULTS.developerCount;
  if (!Number.isInteger(count) || count <= 0) {
    throw new InvalidInputError(`count must be a positive integer, got ${count}`);
  }

  const lang = normalizeLang(options.lang);
  const country = normalizeCountry(options.country);
  const chain = resolveChain(options.httpClient);

  const endpoint = isNumericDevId(devId) ? ENDPOINTS.developerNumeric : ENDPOINTS.developerString;
  // Live-verified encoding quirk: `%2B` in the id is answered with HTTP 404,
  // while a raw `+` (form-decoded to a space server-side, exactly like the
  // hrefs Google embeds on its own pages) resolves. Upstream's `quote()`
  // emits `%2B` and breaks `+` ids; re-encoding the pluses fixes that.
  const encodedId = encodeURIComponent(devId).replace(/%2B/g, "+");
  const url = `${PLAY_STORE_BASE_URL}${endpoint}?id=${encodedId}&hl=${lang}&gl=${country}`;

  let html: string;
  try {
    html = (await chain.get(url)).body;
  } catch (error) {
    if (isHttpStatus(error, 404)) throw new DeveloperNotFoundError(devId, { cause: error });
    throw error;
  }

  const ds3Raw = extractInitDataCallback(html, "ds:3");
  if (ds3Raw === undefined) {
    throw new DataParsingError(`Could not find ds:3 data for ${devId}`);
  }

  return parseDeveloperApps(ds3Raw, devId).slice(0, count);
}
