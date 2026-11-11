/**
 * HTTP client fallback chain.
 *
 * Wraps one or more {@link "src/http/types".HttpClient} adapters and adds the
 * cross-cutting concerns of the library:
 *
 * - user agent rotation (a random UA per request),
 * - rate limiting (minimum delay between requests),
 * - retries with exponential backoff + jitter,
 * - automatic fallback to the next adapter when one keeps failing.
 *
 * Status-code policy (which responses are errors, which are retryable) is
 * centralized here so every adapter stays a dumb transport. This mirrors the
 * Python library's 7-client fallback chain, adapted to the JS ecosystem.
 */

import { DEFAULTS, getHeaders } from "../config";
import { GPlayScraperError, HttpStatusError, NetworkError, RateLimitError } from "../errors";
import { FetchClient } from "./fetch-client";
import { RateLimiter, sleep } from "./rate-limiter";
import type { HttpClient, HttpRequestOptions, HttpResponse } from "./types";

/** Options for {@link HttpClientChain}. */
export interface HttpClientChainOptions {
  /** Adapters to try, in order. Defaults to a single {@link FetchClient}. */
  clients?: HttpClient[];
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
  /** Minimum delay between requests in milliseconds. */
  rateLimitDelayMs?: number;
  /** Retries per adapter before falling back to the next one. */
  retries?: number;
  /** Base delay for exponential backoff, in milliseconds. */
  backoffBaseMs?: number;
  /** Observability hook invoked whenever a request is retried. */
  onRetry?: (info: RetryInfo) => void;
}

/** Payload passed to {@link HttpClientChainOptions.onRetry}. */
export interface RetryInfo {
  url: string;
  attempt: number;
  client: string;
  error: unknown;
}

export class HttpClientChain implements HttpClient {
  readonly name = "http-chain";

  private readonly clients: readonly HttpClient[];
  private readonly rateLimiter: RateLimiter;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly backoffBaseMs: number;
  private readonly onRetry?: (info: RetryInfo) => void;

  constructor(options: HttpClientChainOptions = {}) {
    this.clients = options.clients && options.clients.length > 0 ? options.clients : [new FetchClient()];
    this.rateLimiter = new RateLimiter(options.rateLimitDelayMs ?? DEFAULTS.rateLimitDelayMs);
    this.timeoutMs = options.timeoutMs ?? DEFAULTS.timeoutMs;
    this.retries = options.retries ?? DEFAULTS.retries;
    this.backoffBaseMs = options.backoffBaseMs ?? DEFAULTS.backoffBaseMs;
    this.onRetry = options.onRetry;
  }

  get(url: string, options: HttpRequestOptions = {}): Promise<HttpResponse> {
    return this.request("GET", url, undefined, options);
  }

  post(url: string, body: string, options: HttpRequestOptions = {}): Promise<HttpResponse> {
    return this.request("POST", url, body, options);
  }

  private async request(
    method: "GET" | "POST",
    url: string,
    body: string | undefined,
    options: HttpRequestOptions,
  ): Promise<HttpResponse> {
    await this.rateLimiter.acquire();

    const requestOptions: HttpRequestOptions = {
      ...options,
      headers: { ...options.headers, ...getHeaders() },
      timeoutMs: options.timeoutMs ?? this.timeoutMs,
    };

    let lastError: unknown;

    for (const client of this.clients) {
      for (let attempt = 0; attempt <= this.retries; attempt++) {
        try {
          const response =
            method === "GET"
              ? await client.get(url, requestOptions)
              : await client.post(url, body as string, requestOptions);
          return this.assertOk(response, url);
        } catch (error) {
          lastError = error;
          this.onRetry?.({ url, attempt: attempt + 1, client: client.name, error });
          if (error instanceof GPlayScraperError && !error.retryable) throw error;
          if (attempt < this.retries) {
            await sleep(this.backoffDelayMs(error, attempt));
          }
        }
      }
    }

    throw new NetworkError(`All HTTP clients failed for ${url}`, { cause: lastError });
  }

  /** Applies status-code policy: 2xx passes through, everything else is an error. */
  private assertOk(response: HttpResponse, url: string): HttpResponse {
    const { status } = response;
    if (status >= 200 && status < 300) return response;
    if (status === 429) throw new RateLimitError(url);
    throw new HttpStatusError(status, url);
  }

  /** Exponential backoff with jitter; rate limits wait longer. */
  private backoffDelayMs(error: unknown, attempt: number): number {
    const jitter = Math.random() * 250;
    if (error instanceof RateLimitError) {
      return Math.max(2_000, this.backoffBaseMs * 2 ** attempt) + jitter;
    }
    return this.backoffBaseMs * 2 ** attempt + jitter;
  }
}
