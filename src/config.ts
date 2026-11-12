/**
 * Library configuration: Play Store URLs, defaults, user agents and image
 * sizes. Ported from upstream `gplay_scraper/config.py`.
 */

import type { Collection, ImageSize, ReviewSort } from "./types/common";

/** Base URL of the Google Play Store. */
export const PLAY_STORE_BASE_URL = "https://play.google.com";

/** Play Store endpoints (paths). */
export const ENDPOINTS = {
  /** App details page (HTML). */
  appDetails: "/store/apps/details",
  /** Undocumented batchexecute RPC endpoint. */
  batchexecute: "/_/PlayStoreUi/data/batchexecute",
  /** Search page (HTML). Upstream's `/work/search` is dead (302s away). */
  search: "/store/search",
  /** Developer page for numeric developer ids. */
  developerNumeric: "/store/apps/dev",
  /** Developer page for string developer ids. */
  developerString: "/store/apps/developer",
} as const;

/** Library-wide defaults. */
export const DEFAULTS = {
  /** Request timeout in milliseconds. */
  timeoutMs: 30_000,
  /** Minimum delay between HTTP requests in milliseconds. */
  rateLimitDelayMs: 1_000,
  /** Number of retries per HTTP client before falling back to the next one. */
  retries: 3,
  /** Base delay for exponential backoff between retries, in milliseconds. */
  backoffBaseMs: 500,
  /** Default language code. */
  lang: "en",
  /** Default country code. */
  country: "us",
  /** Default review sort order. */
  reviewsSort: "NEWEST" as ReviewSort,
  /** Default number of reviews to fetch. */
  reviewsCount: 100,
  /** Number of reviews requested per batchexecute call. */
  reviewsBatchSize: 50,
  /** Default number of search results to fetch. */
  searchCount: 100,
  /** Default number of developer apps to fetch. */
  developerCount: 100,
  /** Default number of similar apps to fetch. */
  similarCount: 100,
  /** Default top-chart collection. */
  listCollection: "TOP_FREE" as Collection,
  /** Default top-chart category. */
  listCategory: "APPLICATION",
  /** Default number of list (top chart) apps to fetch. */
  listCount: 100,
  /** Default number of suggestions to fetch. */
  suggestCount: 5,
} as const;

/**
 * Numeric sort codes accepted by the reviews batchexecute RPC.
 * Ported from upstream `utils/constants.py` (`SORT_NAMES`).
 */
export const REVIEW_SORT_IDS: Record<ReviewSort, number> = {
  RELEVANT: 1,
  NEWEST: 2,
  RATING: 3,
};

/**
 * Collection name → Play Store list cluster name.
 * Ported from upstream `utils/constants.py` (`CLUSTER_NAMES`).
 */
export const COLLECTION_CLUSTERS: Record<Collection, string> = {
  TOP_FREE: "topselling_free",
  TOP_PAID: "topselling_paid",
  TOP_GROSSING: "topgrossing",
};

/** User agent pool rotated by the HTTP chain. */
export const USER_AGENTS: readonly string[] = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
];

/** Image size name → googleusercontent size parameter. */
export const IMAGE_SIZES: Record<ImageSize, string> = {
  SMALL: "w512",
  MEDIUM: "w1024",
  LARGE: "w2048",
  ORIGINAL: "w9999",
};

/** Default image size used when none is specified. */
export const DEFAULT_IMAGE_SIZE: ImageSize = "MEDIUM";

/** Returns a random user agent from the pool. */
export function randomUserAgent(): string {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)] ?? USER_AGENTS[0]!;
}

/**
 * Builds the default HTTP headers for a request.
 *
 * @param userAgent Optional explicit user agent; a random one is picked otherwise.
 */
export function getHeaders(userAgent?: string): Record<string, string> {
  return { "User-Agent": userAgent ?? randomUserAgent() };
}

/**
 * Resolves an image size name to its googleusercontent parameter.
 * Unknown names fall back to {@link DEFAULT_IMAGE_SIZE}.
 *
 * @param size Size name (`"SMALL"`, `"MEDIUM"`, `"LARGE"`, `"ORIGINAL"`) or none for the default.
 */
export function getImageSize(size?: string): string {
  const key = (size ?? DEFAULT_IMAGE_SIZE).toUpperCase();
  return IMAGE_SIZES[key as ImageSize] ?? IMAGE_SIZES[DEFAULT_IMAGE_SIZE];
}
