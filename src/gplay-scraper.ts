/**
 * `GPlayScraper` — the facade class aggregating every public method group.
 *
 * Construct one instance to share HTTP configuration (custom adapters,
 * timeout, retries, rate-limit delay) and the rate-limit schedule across
 * all calls. Tree-shakeable standalone functions with default settings
 * are available from the package root for one-off use.
 *
 * Ported from upstream `gplay_scraper/app.py` (`GPlayScraper`), reduced to
 * the idiomatic one-method-per-type surface.
 */

import { app, type AppOptions } from "./methods/app";
import { reviews, type ReviewsOptions } from "./methods/reviews";
import { search, type SearchOptions } from "./methods/search";
import { developer, type DeveloperOptions } from "./methods/developer";
import { similar, type SimilarOptions } from "./methods/similar";
import { list, type ListOptions } from "./methods/list";
import { suggest, suggestNested, type SuggestOptions } from "./methods/suggest";
import { HttpClientChain } from "./http/chain";
import type { HttpClient } from "./http/types";
import type { AppInfo } from "./types/app";
import type { Review } from "./types/reviews";
import type { SearchApp } from "./types/search";
import type { DeveloperApp, SimilarApp } from "./types/cluster";
import type { ListApp } from "./types/list";
import type { Collection } from "./types/common";

/** Constructor options for {@link GPlayScraper}. */
export interface GPlayScraperOptions {
  /**
   * Custom HTTP client, or an ordered fallback list.
   * @default a single FetchClient
   */
  httpClient?: HttpClient | readonly HttpClient[];
  /** Request timeout in milliseconds. @default 30_000 */
  timeoutMs?: number;
  /** Minimum delay between requests, in milliseconds. @default 1_000 */
  rateLimitDelayMs?: number;
  /** Retries per HTTP client before falling back to the next one. @default 3 */
  retries?: number;
  /** Base delay for exponential backoff between retries, in milliseconds. @default 500 */
  backoffBaseMs?: number;
}

/** Method options as accepted on the facade (HTTP wiring is fixed here). */
type FacadeOptions<T> = Omit<T, "httpClient">;

/** Facade over every public method group with shared HTTP wiring. */
export class GPlayScraper {
  private readonly chain: HttpClientChain;

  constructor(options: GPlayScraperOptions = {}) {
    const clients =
      options.httpClient === undefined
        ? []
        : Array.isArray(options.httpClient)
          ? options.httpClient
          : [options.httpClient];
    this.chain = new HttpClientChain({
      clients: clients.length > 0 ? clients : undefined,
      timeoutMs: options.timeoutMs,
      rateLimitDelayMs: options.rateLimitDelayMs,
      retries: options.retries,
      backoffBaseMs: options.backoffBaseMs,
    });
  }

  /** Fetches full details for a Play Store app. See {@link app}. */
  app(appId: string, options: FacadeOptions<AppOptions> = {}): Promise<AppInfo> {
    return app(appId, { ...options, httpClient: this.chain });
  }

  /** Searches the Play Store for apps. See {@link search}. */
  search(query: string, options: FacadeOptions<SearchOptions> = {}): Promise<SearchApp[]> {
    return search(query, { ...options, httpClient: this.chain });
  }

  /** Fetches user reviews for a Play Store app. See {@link reviews}. */
  reviews(appId: string, options: FacadeOptions<ReviewsOptions> = {}): Promise<Review[]> {
    return reviews(appId, { ...options, httpClient: this.chain });
  }

  /** Fetches search suggestions for a term. See {@link suggest}. */
  suggest(term: string, options: FacadeOptions<SuggestOptions> = {}): Promise<string[]> {
    return suggest(term, { ...options, httpClient: this.chain });
  }

  /** Fetches nested suggestions (suggestions for suggestions). See {@link suggestNested}. */
  suggestNested(term: string, options: FacadeOptions<SuggestOptions> = {}): Promise<Record<string, string[]>> {
    return suggestNested(term, { ...options, httpClient: this.chain });
  }

  /** Fetches the apps published by a developer. See {@link developer}. */
  developer(devId: string, options: FacadeOptions<DeveloperOptions> = {}): Promise<DeveloperApp[]> {
    return developer(devId, { ...options, httpClient: this.chain });
  }

  /** Fetches apps similar to a Play Store app. See {@link similar}. */
  similar(appId: string, options: FacadeOptions<SimilarOptions> = {}): Promise<SimilarApp[]> {
    return similar(appId, { ...options, httpClient: this.chain });
  }

  /** Fetches a Play Store top chart. See {@link list}. */
  list(
    collection: Collection = "TOP_FREE",
    options: FacadeOptions<ListOptions> = {},
  ): Promise<ListApp[]> {
    return list(collection, { ...options, httpClient: this.chain });
  }
}
