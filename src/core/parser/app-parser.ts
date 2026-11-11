/**
 * App details page parser: raw `ds:5` object literal → `AppInfo`.
 * Ported from upstream `core/gplay_parser.py` (`AppParser`).
 *
 * Pipeline (mirroring upstream `parse_app_data` / `format_app_data`):
 * 1. repair the JS object literal into JSON (with bracket-matching fallback),
 * 2. extract every field via {@link APP_SPECS},
 * 3. size image URLs per the `assets` option,
 * 4. optionally fill missing rating fields from a fallback locale fetch,
 * 5. zero-fill unavailable metrics and compute install rates,
 * 6. map internal names onto the public `AppInfo` shape.
 */

import { alternativeJsonClean, cleanJsonString } from "../../utils/json";
import { withImageSize } from "../../utils/image-size";
import { timestampToPlayDate } from "../../utils/dates";
import { getPublisherCountry } from "../../utils/publisher-country";
import {
  calculateAppAge,
  calculateDailyInstalls,
  calculateMonthlyInstalls,
} from "../../utils/metrics";
import { APP_SPECS, extractSpec } from "../element-specs";
import type { AppInfo, RatingsHistogram } from "../../types/app";
import type { ImageSize } from "../../types/common";
import { PLAY_STORE_BASE_URL, ENDPOINTS } from "../../config";
import { DataParsingError } from "../../errors";

/** Options for parsing an app page. */
export interface ParseAppOptions {
  /** App package id (used for the canonical URL). */
  appId: string;
  /** Image size applied to icon/header/screenshots. Defaults to MEDIUM. */
  assets?: ImageSize;
  /** Reference date for age/install-rate metrics (defaults to now). */
  now?: Date;
}

/** Internal, pre-finalization details keyed like upstream spec names. */
export type RawDetails = Record<string, unknown>;

/** Repairs and parses a `ds:5` object literal; throws `DataParsingError` when hopeless. */
export function parseDs5Payload(ds5Raw: string): unknown {
  try {
    const parsed = JSON.parse(cleanJsonString(ds5Raw)) as { data?: unknown };
    return parsed.data ?? parsed;
  } catch (primaryError) {
    try {
      const repaired = JSON.parse(alternativeJsonClean(ds5Raw)) as { data?: unknown };
      return repaired.data ?? repaired;
    } catch {
      throw new DataParsingError(`Failed to parse app dataset: ${(primaryError as Error).message}`);
    }
  }
}

/**
 * Runs every app spec against the parsed dataset and applies image sizing.
 * Ported from `AppParser.parse_app_data` (first half).
 */
export function parseAppData(ds5Raw: string, options: ParseAppOptions): RawDetails {
  const data = parseDs5Payload(ds5Raw);
  const details: RawDetails = {};

  for (const [key, element] of Object.entries(APP_SPECS)) {
    const value = extractSpec(data, element);

    if ((key === "icon" || key === "headerImage" || key === "videoImage") && value) {
      details[key] = withImageSize(value as string, options.assets);
    } else if (key === "screenshots" && value) {
      details[key] = (value as unknown[])
        .filter((url): url is string => Boolean(url))
        .map((url) => withImageSize(url, options.assets));
    } else {
      details[key] = value;
    }
  }

  details.appId = options.appId;
  details.url = `${PLAY_STORE_BASE_URL}${ENDPOINTS.appDetails}?id=${options.appId}`;
  details.publisherCountry = getPublisherCountry(
    details.developerPhone as string | undefined,
    details.developerAddress as string | undefined,
  );

  return details;
}

/** Rating fields eligible for the fallback-locale refill, like upstream. */
const RATING_FIELDS = ["released", "score", "ratings", "reviews", "histogram"] as const;

/** Returns the rating fields that are missing or all-zero. */
export function missingRatingFields(details: RawDetails): string[] {
  const missing: string[] = [];
  for (const field of RATING_FIELDS) {
    const value = details[field];
    if (Array.isArray(value) && value.every((count) => count === 0)) {
      missing.push(field);
    } else if (!value) {
      missing.push(field);
    }
  }
  return missing;
}

/** Python-style truthiness for the values the fallback refill deals with. */
function pyTruthy(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(value);
}

/**
 * Fills missing rating fields from a fallback-locale dataset.
 * Ported from `AppParser.parse_app_data` (fallback half). Only truthy values
 * override; missing fields stay missing.
 */
export function applyRatingFallback(details: RawDetails, fallbackDs5Raw: string): void {
  const missing = missingRatingFields(details);
  if (missing.length === 0) return;

  let fallbackData: unknown;
  try {
    fallbackData = parseDs5Payload(fallbackDs5Raw);
  } catch {
    return;
  }

  for (const field of missing) {
    const element = APP_SPECS[field as keyof typeof APP_SPECS];
    if (!element) continue;
    const fallbackValue = extractSpec(fallbackData, element);
    if (pyTruthy(fallbackValue)) details[field] = fallbackValue;
  }
}

/**
 * Zero-fills unavailable metrics, computes install rates and maps internal
 * names onto the public `AppInfo` shape.
 * Ported from `AppParser.parse_app_data` (second half) + `format_app_data`.
 */
export function finalizeAppData(details: RawDetails, now: Date): AppInfo {
  // Zero-fills for unavailable aggregate metrics.
  for (const field of ["score", "ratings", "reviews", "installs", "minInstalls"] as const) {
    if (!details[field]) details[field] = 0;
  }

  // Install-rate metrics derived from the release date.
  const released = details.released as string | undefined;
  const installsOf = (key: string): number | string | undefined => details[key] as number | string | undefined;
  if (released) {
    details.appAge = calculateAppAge(released, now);
    details.dailyInstalls = calculateDailyInstalls(installsOf("installs"), released, now);
    details.minDailyInstalls = calculateDailyInstalls(installsOf("minInstalls"), released, now);
    details.realDailyInstalls = calculateDailyInstalls(installsOf("realInstalls"), released, now);
    details.monthlyInstalls = calculateMonthlyInstalls(installsOf("installs"), released, now);
    details.minMonthlyInstalls = calculateMonthlyInstalls(installsOf("minInstalls"), released, now);
    details.realMonthlyInstalls = calculateMonthlyInstalls(installsOf("realInstalls"), released, now);
  } else {
    details.appAge = 0;
    details.dailyInstalls = 0;
    details.minDailyInstalls = 0;
    details.realDailyInstalls = 0;
    details.monthlyInstalls = 0;
    details.minMonthlyInstalls = 0;
    details.realMonthlyInstalls = 0;
  }

  const of = <T>(key: string): T | undefined => details[key] as T | undefined;

  return {
    appId: details.appId as string,
    title: of("title"),
    summary: of("summary"),
    description: of("description"),
    genre: of("genre"),
    genreId: of("genreId"),
    categories: (details.categories as string[] | undefined) ?? [],
    available: (details.available as boolean | undefined) ?? false,
    released: of("released"),
    appAgeDays: of("appAge"),
    lastUpdated: timestampToPlayDate(details.updated) as string | number | undefined,
    icon: of("icon"),
    headerImage: of("headerImage"),
    screenshots: (details.screenshots as string[] | undefined) ?? [],
    video: of("video"),
    videoImage: of("videoImage"),
    installs: of("installs") ?? 0,
    minInstalls: (of("minInstalls") as number | undefined) ?? 0,
    realInstalls: of("realInstalls"),
    dailyInstalls: of("dailyInstalls"),
    minDailyInstalls: of("minDailyInstalls"),
    realDailyInstalls: of("realDailyInstalls"),
    monthlyInstalls: of("monthlyInstalls"),
    minMonthlyInstalls: of("minMonthlyInstalls"),
    realMonthlyInstalls: of("realMonthlyInstalls"),
    score: (of("score") as number | undefined) ?? 0,
    ratings: (of("ratings") as number | undefined) ?? 0,
    reviews: (of("reviews") as number | undefined) ?? 0,
    histogram: (details.histogram as RatingsHistogram | undefined) ?? [0, 0, 0, 0, 0],
    adSupported: of("adSupported"),
    containsAds: (of("containsAds") as boolean | undefined) ?? false,
    version: of("version"),
    androidVersion: of("androidVersion"),
    maxAndroidApi: of("maxandroidapi"),
    minAndroidApi: of("minandroidapi"),
    appBundle: of("appBundle"),
    contentRating: of("contentRating"),
    contentRatingDescription: of("contentRatingDescription"),
    whatsNew: of("whatsNew"),
    permissions: (details.permissions as Record<string, string[]> | undefined) ?? {},
    dataSafety: (details.dataSafety as string[] | undefined) ?? [],
    price: of("price"),
    currency: of("currency"),
    free: (of("free") as boolean | undefined) ?? false,
    offersIAP: (of("offersIAP") as boolean | undefined) ?? false,
    inAppProductPrice: of("inAppProductPrice"),
    sale: of("sale"),
    originalPrice: of("originalPrice"),
    developer: of("developer"),
    developerId: of("developerId"),
    developerEmail: of("developerEmail"),
    developerWebsite: of("developerWebsite"),
    developerAddress: of("developerAddress"),
    developerPhone: of("developerPhone"),
    publisherCountry: (details.publisherCountry as string | undefined) ?? "Unknown",
    privacyPolicy: of("privacyPolicy"),
    appUrl: details.url as string,
  };
}
