/**
 * gplay-scraper — TypeScript Google Play Store scraper.
 *
 * Foundation layer (errors, config, HTTP chain, utils). The 7 public method
 * groups land in Phase 2+ — see TODO.md.
 */

export const VERSION = "0.1.0";

// ── Errors ──────────────────────────────────────────────────────────────────
export {
  GPlayScraperError,
  InvalidInputError,
  NetworkError,
  TimeoutError,
  HttpStatusError,
  RateLimitError,
  NotFoundError,
  AppNotFoundError,
  DeveloperNotFoundError,
  SearchNotFoundError,
  ReviewsNotFoundError,
  ListNotFoundError,
  ClusterNotFoundError,
  DataParsingError,
} from "./errors";
export type { GPlayErrorOptions } from "./errors";

// ── Config ──────────────────────────────────────────────────────────────────
export {
  PLAY_STORE_BASE_URL,
  ENDPOINTS,
  DEFAULTS,
  REVIEW_SORT_IDS,
  COLLECTION_CLUSTERS,
  USER_AGENTS,
  IMAGE_SIZES,
  DEFAULT_IMAGE_SIZE,
  randomUserAgent,
  getHeaders,
  getImageSize,
} from "./config";

// ── Types ───────────────────────────────────────────────────────────────────
export type { ImageSize, ReviewSort, Collection, LocaleOptions } from "./types/common";

// ── HTTP layer ───────────────────────────────────────────────────────────────
export { FetchClient } from "./http/fetch-client";
export type { FetchClientOptions, FetchFn } from "./http/fetch-client";
export { HttpClientChain } from "./http/chain";
export type { HttpClientChainOptions, RetryInfo } from "./http/chain";
export { RateLimiter, sleep } from "./http/rate-limiter";
export type { HttpClient, HttpRequestOptions, HttpResponse } from "./http/types";
