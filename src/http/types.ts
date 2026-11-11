/**
 * HTTP client abstraction.
 *
 * Adapters are dumb transports: they resolve with a response for any status
 * code and only reject on transport-level failures (DNS, TLS, timeout, …).
 * Status-code policy, user agent rotation, rate limiting and retries are
 * handled centrally by {@link "src/http/chain"}.
 */

/** Options passed to every adapter request. */
export interface HttpRequestOptions {
  /** Request headers. */
  headers?: Record<string, string>;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
}

/** Normalized HTTP response returned by every adapter. */
export interface HttpResponse {
  /** HTTP status code. */
  status: number;
  /** Response body as text. */
  body: string;
  /** Response headers (lower-cased keys). */
  headers: Record<string, string>;
  /** Final URL (after redirects). */
  url: string;
}

/**
 * A pluggable HTTP transport.
 *
 * Implement this interface and pass an instance to
 * `new GPlayScraper({ httpClient })` (or directly to
 * {@link "src/http/chain"}.HttpClientChain) to use a custom stack.
 */
export interface HttpClient {
  /** Adapter name, used in error messages and logs. */
  readonly name: string;
  get(url: string, options?: HttpRequestOptions): Promise<HttpResponse>;
  post(url: string, body: string, options?: HttpRequestOptions): Promise<HttpResponse>;
}
