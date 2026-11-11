/**
 * Shared wiring for public method modules: chain construction from user
 * options and URL helpers. Not part of the public API.
 */

import { HttpClientChain } from "../http/chain";
import type { HttpClient } from "../http/types";
import { PLAY_STORE_BASE_URL } from "../config";

/** Options shared by every method module. */
export interface MethodBaseOptions {
  /** Custom HTTP client (or ordered fallback list). Defaults to `FetchClient`. */
  httpClient?: HttpClient | readonly HttpClient[];
}

/** Builds a chain from a user-supplied client/list, or a default one. */
export function resolveChain(httpClient?: HttpClient | readonly HttpClient[]): HttpClientChain {
  // A pre-built chain (e.g. held by the GPlayScraper facade) is reused
  // as-is so its configuration and rate-limit state survive across calls.
  if (httpClient instanceof HttpClientChain) return httpClient;
  const clients = httpClient === undefined ? [] : Array.isArray(httpClient) ? httpClient : [httpClient];
  return new HttpClientChain({ clients: clients.length > 0 ? clients : undefined });
}

/** Joins base URL and a path with query parameters (undefined values skipped). */
export function buildUrl(
  path: string,
  params: Record<string, string | number | undefined>,
  baseUrl: string = PLAY_STORE_BASE_URL,
): string {
  const query = Object.entries(params)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join("&");
  return `${baseUrl}${path}${query ? `?${query}` : ""}`;
}

/** Type guard: does this thrown error carry an HTTP status code? */
export function isHttpStatus(error: unknown, status: number): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: unknown }).status === status
  );
}
