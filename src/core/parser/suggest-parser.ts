/**
 * Suggest parser: raw `IJ4APc` batchexecute response → suggestion terms.
 *
 * The suggestions RPC answers with the standard batchexecute envelope. Its
 * inner payload is a 1-element array whose first row mixes three slots:
 *
 * - `inner[0][0]` — the suggestion tuples (each `[0]` is the term),
 * - `inner[0][1]` — a session token (unused),
 * - `inner[0][2]` — throttling hints (unused).
 *
 * A `null` inner payload or a `null` terms slot is a valid "no suggestions"
 * answer (the RPC replies this way for gibberish queries) and yields `[]`;
 * a body that is not a usable batchexecute response throws instead —
 * unlike reviews, upstream's suggest path treats those as parse errors.
 */

import { parseBatchexecuteResponse } from "../batchexecute";
import { DataParsingError } from "../../errors";

/**
 * Parses a full `IJ4APc` batchexecute response body into suggestion terms.
 *
 * @returns The suggestion terms, in the order served by the RPC.
 * @throws DataParsingError when the body is not a usable batchexecute
 *   response (bad XSSI prefix, malformed JSON, missing RPC entry or an
 *   unexpected payload shape).
 */
export function parseSuggestResponse(body: string): string[] {
  const entries = parseBatchexecuteResponse(body); // throws DataParsingError
  const entry = entries.find((e) => e.rpcId === "IJ4APc") ?? entries[0];
  if (entry === undefined) {
    throw new DataParsingError("Suggestions payload is missing its IJ4APc entry");
  }
  const payload = entry.payload;
  // Upstream: `data is None` → empty suggestions.
  if (payload === null || payload === undefined) return [];
  if (!Array.isArray(payload) || payload.length === 0) {
    throw new DataParsingError("Suggestions payload is not a usable array");
  }

  // Terms live at inner[0][0], one string per tuple's [0] slot. A null or
  // missing terms slot means "no suggestions" (observed for gibberish
  // queries), not a parse failure.
  const termsRow = payload[0];
  if (!Array.isArray(termsRow)) return [];
  const termTuples = termsRow[0];
  if (!Array.isArray(termTuples)) return [];

  return termTuples
    .map((tuple) => (Array.isArray(tuple) ? tuple[0] : tuple))
    .filter((term): term is string => typeof term === "string" && term.length > 0);
}
