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
  SuggestNotFoundError,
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
export type { AppInfo, RatingsHistogram, Permissions } from "./types/app";
export type { SearchApp, SearchPrice } from "./types/search";
export type { Review } from "./types/reviews";
export type { ClusterApp, DeveloperApp, SimilarApp } from "./types/cluster";
export type { ListApp } from "./types/list";

// ── Methods ─────────────────────────────────────────────────────────────────
export { app } from "./methods/app";
export type { AppOptions } from "./methods/app";
export { search } from "./methods/search";
export type { SearchOptions } from "./methods/search";
export { reviews } from "./methods/reviews";
export type { ReviewsOptions } from "./methods/reviews";
export { developer } from "./methods/developer";
export type { DeveloperOptions } from "./methods/developer";
export { similar } from "./methods/similar";
export type { SimilarOptions } from "./methods/similar";
export { list } from "./methods/list";
export type { ListOptions } from "./methods/list";
export { suggest, suggestNested } from "./methods/suggest";
export type { SuggestOptions } from "./methods/suggest";

// ── Facade ──────────────────────────────────────────────────────────────────
export { GPlayScraper } from "./gplay-scraper";
export type { GPlayScraperOptions } from "./gplay-scraper";

// ── Parsing internals (advanced use) ────────────────────────────────────────
export {
  buildBatchexecuteBody,
  batchexecuteUrl,
  parseBatchexecuteResponse,
} from "./core/batchexecute";
export {
  parseSearchDataset,
  parseSearchCard,
  parseExactMatchCard,
  parseSearchContinuation,
} from "./core/parser/search-parser";
export { parseReview, parseReviewsResponse } from "./core/parser/reviews-parser";
export { parseSuggestResponse } from "./core/parser/suggest-parser";
export { parseListPayload } from "./core/parser/list-parser";
export { buildListPayload, LIST_RPC_ID } from "./core/list-payload";
export {
  extractClusterPath,
  isNumericDevId,
  parseClusterCard,
  parseDeveloperApps,
  parseSimilarApps,
} from "./core/parser/cluster-parser";

// ── Parsing internals (advanced use) ────────────────────────────────────────
export {
  APP_SPECS,
  CLUSTER_SPECS,
  LIST_SPECS,
  extractSpec,
  parsePermissions,
  spec,
  type ElementSpec,
  type SpecPath,
  type AppSpecKey,
  type ClusterSpecKey,
  type ListSpecKey,
} from "./core/element-specs";
export {
  parseAppData,
  finalizeAppData,
  applyRatingFallback,
  missingRatingFields,
} from "./core/parser/app-parser";

// ── HTTP layer ───────────────────────────────────────────────────────────────
export { FetchClient } from "./http/fetch-client";
export type { FetchClientOptions, FetchFn } from "./http/fetch-client";
export { HttpClientChain } from "./http/chain";
export type { HttpClientChainOptions, RetryInfo } from "./http/chain";
export { RateLimiter, sleep } from "./http/rate-limiter";
export type { HttpClient, HttpRequestOptions, HttpResponse } from "./http/types";
