/**
 * Default HTTP adapter backed by the global `fetch` (Bun, Node ≥ 18).
 *
 * The underlying `fetch` implementation is injectable for testing purposes.
 */

import { DEFAULTS } from "../config";
import { NetworkError, TimeoutError } from "../errors";
import type { HttpClient, HttpRequestOptions, HttpResponse } from "./types";

/** Minimal structural fetch signature (avoids requiring Bun's full `typeof fetch`). */
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** Options for {@link FetchClient}. */
export interface FetchClientOptions {
  /** Custom fetch implementation. Defaults to `globalThis.fetch`. */
  fetchFn?: FetchFn;
  /** Default timeout in milliseconds. */
  timeoutMs?: number;
}

export class FetchClient implements HttpClient {
  readonly name = "fetch";

  private readonly fetchFn: FetchFn;
  private readonly defaultTimeoutMs: number;

  constructor(options: FetchClientOptions = {}) {
    this.fetchFn = options.fetchFn ?? ((url, init) => globalThis.fetch(url, init));
    this.defaultTimeoutMs = options.timeoutMs ?? DEFAULTS.timeoutMs;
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
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;

    const headers: Record<string, string> = { ...options.headers };
    if (body !== undefined && headers["Content-Type"] === undefined) {
      // batchexecute RPC bodies are always form-encoded.
      headers["Content-Type"] = "application/x-www-form-urlencoded;charset=UTF-8";
    }

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method,
        headers,
        body,
        redirect: "follow",
        signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined,
      });
    } catch (error) {
      throw this.toNetworkError(error, url, timeoutMs);
    }

    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      throw this.toNetworkError(error, url, timeoutMs);
    }

    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      responseHeaders[key.toLowerCase()] = value;
    });

    return {
      status: response.status,
      body: text,
      headers: responseHeaders,
      url: response.url || url,
    };
  }

  private toNetworkError(error: unknown, url: string, timeoutMs: number): NetworkError {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      return new TimeoutError(url, timeoutMs, { cause: error });
    }
    const detail = error instanceof Error ? error.message : String(error);
    return new NetworkError(`Request failed for ${url}: ${detail}`, { cause: error });
  }
}
