/**
 * batchexecute RPC plumbing.
 *
 * Google Play's internal RPC endpoint (`/_/PlayStoreUi/data/batchexecute`)
 * powers reviews, search suggestions and search pagination. Requests are
 * form-encoded `f.req` envelopes wrapping one or more `["rpcId", payload,
 * null, "generic"]` calls; responses carry an XSSI prefix (`)]}'`) and nest
 * each RPC's payload as a JSON string.
 */

import { ENDPOINTS, PLAY_STORE_BASE_URL } from "../config";
import { DataParsingError } from "../errors";

/** One parsed RPC response entry. */
export interface RpcResponseEntry {
  /** RPC id, e.g. `"oCPfdb"`. */
  rpcId: string;
  /** Decoded inner payload (`null` when the RPC returned nothing). */
  payload: unknown;
}

/**
 * Builds the urlencoded request body for a single-RPC batchexecute request.
 *
 * @param rpcId RPC id, e.g. `"qnKhOb"`.
 * @param payload Payload value (or its pre-serialized string).
 */
export function buildBatchexecuteBody(rpcId: string, payload: unknown): string {
  const serialized = typeof payload === "string" ? payload : JSON.stringify(payload);
  const freq = JSON.stringify([[[rpcId, serialized, null, "generic"]]]);
  return `f.req=${encodeURIComponent(freq)}`;
}

/** Query parameters for {@link batchexecuteUrl}. */
export interface BatchexecuteUrlOptions {
  /**
   * RPC id(s), comma-separated for multi-RPC requests. Omitted by RPCs that
   * address the payload directly (reviews' `oCPfdb`).
   */
  rpcIds?: string;
  /** Language code. */
  lang?: string;
  /** Country code. */
  country?: string;
  /** Store page path the request is attributed to. */
  sourcePath?: string;
}

/** Builds a batchexecute URL with the standard parameter set. */
export function batchexecuteUrl(options: BatchexecuteUrlOptions): string {
  const params = new URLSearchParams();
  if (options.rpcIds !== undefined) params.set("rpcids", options.rpcIds);
  if (options.sourcePath !== undefined) params.set("source-path", options.sourcePath);
  if (options.lang !== undefined) params.set("hl", options.lang);
  if (options.country !== undefined) params.set("gl", options.country);
  return `${PLAY_STORE_BASE_URL}${ENDPOINTS.batchexecute}?${params.toString()}`;
}

/**
 * Parses a batchexecute response body into RPC entries.
 *
 * @throws DataParsingError when the body is not a batchexecute response.
 */
export function parseBatchexecuteResponse(body: string): RpcResponseEntry[] {
  if (!body.startsWith(")]}'")) {
    throw new DataParsingError("Response is not a batchexecute payload (missing XSSI prefix)");
  }

  let outer: unknown;
  try {
    outer = JSON.parse(body.slice(4).trim());
  } catch (error) {
    throw new DataParsingError(`Malformed batchexecute response: ${(error as Error).message}`);
  }
  if (!Array.isArray(outer)) {
    throw new DataParsingError("Malformed batchexecute response: expected an array");
  }

  const entries: RpcResponseEntry[] = [];
  for (const entry of outer) {
    if (!Array.isArray(entry) || typeof entry[1] !== "string") continue;
    let payload: unknown = null;
    if (typeof entry[2] === "string") {
      try {
        payload = JSON.parse(entry[2]);
      } catch {
        payload = null;
      }
    }
    entries.push({ rpcId: entry[1] as string, payload });
  }
  return entries;
}
