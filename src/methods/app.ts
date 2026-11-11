/**
 * Public `app()` method: fetches and parses a Play Store app details page.
 * Ported from upstream `AppMethods.app_analyze` + `AppScraper`.
 */

import { ENDPOINTS } from "../config";
import { AppNotFoundError, DataParsingError, InvalidInputError } from "../errors";
import type { AppInfo } from "../types/app";
import type { ImageSize, LocaleOptions } from "../types/common";
import { extractInitDataCallback } from "../utils/init-data";
import { normalizeCountry, normalizeLang } from "../utils/lang-country";
import { addCount, phoCount } from "../utils/publisher-country";
import {
  applyRatingFallback,
  finalizeAppData,
  missingRatingFields,
  parseAppData,
} from "../core/parser/app-parser";
import { buildUrl, resolveChain, type MethodBaseOptions } from "./shared";
import type { HttpClientChain } from "../http/chain";

/** Options for {@link app}. */
export interface AppOptions extends LocaleOptions, MethodBaseOptions {
  /** Size applied to icon, header image and screenshots. */
  assets?: ImageSize;
}

/**
 * Fetches full details for a Play Store app.
 *
 * @param appId Package id, e.g. `"com.whatsapp"`.
 * @param options Locale, image size and HTTP client overrides.
 * @returns Fully typed {@link AppInfo} with 65+ fields.
 *
 * @throws InvalidInputError for empty/invalid app ids.
 * @throws AppNotFoundError when the app does not exist (HTTP 404).
 * @throws DataParsingError when the page cannot be parsed.
 * @throws NetworkError when the request ultimately fails.
 */
export async function app(appId: string, options: AppOptions = {}): Promise<AppInfo> {
  if (typeof appId !== "string" || appId.trim() === "") {
    throw new InvalidInputError("appId must be a non-empty string");
  }

  const lang = normalizeLang(options.lang);
  const country = normalizeCountry(options.country);
  const chain = resolveChain(options.httpClient);

  // 1. Primary fetch in the requested locale.
  const ds5Raw = await fetchAppDataset(appId, chain, { lang, country });
  const details = parseAppData(ds5Raw, { appId, assets: options.assets });

  // 2. Rating fields are frequently absent for region-restricted apps; refill
  //    them from a fallback locale guessed from developer contact info.
  if (missingRatingFields(details).length > 0) {
    const fallbackCountry =
      phoCount(details.developerPhone as string | undefined)
      ?? addCount(details.developerAddress as string | undefined);

    // Best-effort: failures are swallowed, like upstream.
    try {
      const fallbackRaw = fallbackCountry
        ? await fetchAppDataset(appId, chain, { lang: "en", country: fallbackCountry })
        : await fetchAppDataset(appId, chain, { noLocale: true });
      applyRatingFallback(details, fallbackRaw);
    } catch {
      // keep the primary data
    }
  }

  return finalizeAppData(details, new Date());
}

/** Fetches the app details page and returns its raw `ds:5` object literal. */
async function fetchAppDataset(
  appId: string,
  chain: HttpClientChain,
  locale: { lang?: string; country?: string; noLocale?: boolean },
): Promise<string> {
  const url =
    locale.noLocale || (!locale.lang && !locale.country)
      ? buildUrl(ENDPOINTS.appDetails, { id: appId })
      : buildUrl(ENDPOINTS.appDetails, { id: appId, hl: locale.lang, gl: locale.country });

  let html: string;
  try {
    html = (await chain.get(url)).body;
  } catch (error) {
    if (isHttpStatus(error, 404)) throw new AppNotFoundError(appId, { cause: error });
    throw error;
  }

  const ds5Raw = extractInitDataCallback(html, "ds:5");
  if (ds5Raw === undefined) {
    throw new DataParsingError(`Could not find ds:5 data for ${appId}`);
  }
  return ds5Raw;
}

function isHttpStatus(error: unknown, status: number): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: unknown }).status === status
  );
}
