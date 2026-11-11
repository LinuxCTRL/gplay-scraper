/**
 * Error hierarchy for gplay-scraper.
 *
 * All errors thrown by this library extend {@link GPlayScraperError}, so a
 * consumer can catch a single type. Errors carry a `retryable` flag used by
 * the HTTP chain to decide whether a failed request is worth retrying.
 */

/** Options accepted by every error in this library. */
export interface GPlayErrorOptions {
  /** Underlying error (if any). */
  cause?: unknown;
  /** Whether the failed operation might succeed if retried. Defaults to `false`. */
  retryable?: boolean;
}

/** Base error for everything thrown by gplay-scraper. */
export class GPlayScraperError extends Error {
  /** Whether the failed operation might succeed if retried. */
  readonly retryable: boolean;

  constructor(message: string, options: GPlayErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = new.target.name;
    this.retryable = options.retryable ?? false;
  }
}

/** Invalid argument passed to a public method (empty app id, bad query, …). */
export class InvalidInputError extends GPlayScraperError {}

/** Base class for transport-level failures. Retryable by default. */
export class NetworkError extends GPlayScraperError {
  constructor(message: string, options: GPlayErrorOptions = {}) {
    super(message, { ...options, retryable: options.retryable ?? true });
  }
}

/** Request timed out. */
export class TimeoutError extends NetworkError {
  constructor(url: string, timeoutMs: number, options?: GPlayErrorOptions) {
    super(`Request timed out after ${timeoutMs}ms: ${url}`, options);
  }
}

/** Non-2xx HTTP status. `retryable` is derived from the status code. */
export class HttpStatusError extends NetworkError {
  readonly status: number;

  constructor(status: number, url: string, options?: GPlayErrorOptions) {
    super(`HTTP ${status} error for ${url}`, {
      ...options,
      retryable: status === 403 || status === 408 || status === 429 || status >= 500,
    });
    this.status = status;
  }
}

/** HTTP 429 — Google Play is throttling us. */
export class RateLimitError extends NetworkError {
  constructor(url: string, options?: GPlayErrorOptions) {
    super(`Rate limited (HTTP 429) for ${url}`, options);
  }
}

/** A Play Store resource (app, developer, …) does not exist. Not retryable. */
export class NotFoundError extends GPlayScraperError {
  /** Kind of resource, e.g. `"app"`. */
  readonly resource: string;
  /** Identifier of the missing resource. */
  readonly id: string;

  constructor(message: string, resource: string, id: string, options?: GPlayErrorOptions) {
    super(message, options);
    this.resource = resource;
    this.id = id;
  }
}

/** App id does not exist on the Play Store. */
export class AppNotFoundError extends NotFoundError {
  constructor(appId: string, options?: GPlayErrorOptions) {
    super(`App not found: ${appId}`, "app", appId, options);
  }
}

/** Developer id does not exist on the Play Store. */
export class DeveloperNotFoundError extends NotFoundError {
  constructor(devId: string, options?: GPlayErrorOptions) {
    super(`Developer not found: ${devId}`, "developer", devId, options);
  }
}

/** Search returned no usable dataset. */
export class SearchNotFoundError extends NotFoundError {
  constructor(query: string, options?: GPlayErrorOptions) {
    super(`Search not found: ${query}`, "search", query, options);
  }
}

/** App has no (more) reviews available. */
export class ReviewsNotFoundError extends NotFoundError {
  constructor(appId: string, options?: GPlayErrorOptions) {
    super(`Reviews not found for app: ${appId}`, "reviews", appId, options);
  }
}

/** Search suggestions are unavailable for the term. */
export class SuggestNotFoundError extends NotFoundError {
  constructor(term: string, options?: GPlayErrorOptions) {
    super(`Suggestions not found for: ${term}`, "suggest", term, options);
  }
}

/** Collection/category combination does not exist. */
export class ListNotFoundError extends NotFoundError {
  constructor(collection: string, category: string, options?: GPlayErrorOptions) {
    super(`List not found: ${collection}/${category}`, "list", `${collection}/${category}`, options);
  }
}

/** Similar-apps cluster does not exist for the app. */
export class ClusterNotFoundError extends NotFoundError {
  constructor(clusterUrl: string, options?: GPlayErrorOptions) {
    super(`Cluster not found: ${clusterUrl}`, "cluster", clusterUrl, options);
  }
}

/** A page or payload was fetched but could not be parsed. */
export class DataParsingError extends GPlayScraperError {
  constructor(message: string, options?: GPlayErrorOptions) {
    super(message, options);
  }
}
