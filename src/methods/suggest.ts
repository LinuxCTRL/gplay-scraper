/**
 * Public `suggest()` method: fetches Play Store search suggestions for a
 * term. Ported from upstream `SuggestMethods.suggest_analyze` +
 * `SuggestScraper` + `suggest_nested`.
 *
 * Suggestions are served by the `IJ4APc` batchexecute RPC (the store's
 * autocomplete): given a term, it returns related search queries — useful
 * for keyword research and ASO. `suggestNested()` additionally fetches
 * suggestions for each suggestion, one level deep.
 */

import { DEFAULTS } from "../config";
import { InvalidInputError, SuggestNotFoundError } from "../errors";
import type { LocaleOptions } from "../types/common";
import { batchexecuteUrl, buildBatchexecuteBody } from "../core/batchexecute";
import { parseSuggestResponse } from "../core/parser/suggest-parser";
import { normalizeCountry, normalizeLang } from "../utils/lang-country";
import { isHttpStatus, resolveChain, type MethodBaseOptions } from "./shared";

/** Options for {@link suggest} and {@link suggestNested}. */
export interface SuggestOptions extends LocaleOptions, MethodBaseOptions {
  /** Maximum number of suggestions. Defaults to 5. */
  count?: number;
}

/** Payload spec, upstream verbatim: `[10]` requests ten candidates. */
const REQUEST_SIZE = [10] as const;
const SUGGEST_DEPTH = [2] as const;

/**
 * Fetches search suggestions for a term.
 *
 * @param term Search term, e.g. `"fitness"`.
 * @param options Suggestion count, locale and HTTP client overrides.
 * @returns Suggestion terms, up to `options.count`.
 *
 * @throws InvalidInputError for empty terms, invalid counts or malformed
 *   locale codes.
 * @throws SuggestNotFoundError when the RPC answers HTTP 404.
 * @throws DataParsingError when the response cannot be parsed.
 * @throws NetworkError when the request ultimately fails.
 */
export async function suggest(term: string, options: SuggestOptions = {}): Promise<string[]> {
  if (typeof term !== "string" || term.trim() === "") {
    throw new InvalidInputError("term must be a non-empty string");
  }
  const count = options.count ?? DEFAULTS.suggestCount;
  if (!Number.isInteger(count) || count <= 0) {
    throw new InvalidInputError(`count must be a positive integer, got ${count}`);
  }

  const lang = normalizeLang(options.lang);
  const country = normalizeCountry(options.country);
  const chain = resolveChain(options.httpClient);
  const url = batchexecuteUrl({ rpcIds: "IJ4APc", lang, country });

  // Payload layout (upstream verbatim): [[null, [term], [10], [2], 4]] —
  // the RPC decides how many candidates to serve; count is applied by
  // slicing client-side.
  const payload = [[null, [term], [...REQUEST_SIZE], [...SUGGEST_DEPTH], 4]];

  let suggestions: string[];
  try {
    const response = await chain.post(url, buildBatchexecuteBody("IJ4APc", JSON.stringify(payload)), {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
    suggestions = parseSuggestResponse(response.body);
  } catch (error) {
    if (isHttpStatus(error, 404)) throw new SuggestNotFoundError(term, { cause: error });
    throw error;
  }

  return suggestions.slice(0, count);
}

/**
 * Fetches suggestions for a term, then suggestions for each of those
 * suggestions (one level deep).
 *
 * Each second-level call is issued sequentially through the same HTTP chain,
 * so the shared rate limiter spaces the requests out.
 *
 * @param term Search term, e.g. `"fitness"`.
 * @param options Suggestion count per level, locale and HTTP client overrides.
 * @returns Map of first-level suggestion → its suggestions.
 *
 * @throws Same errors as {@link suggest}.
 */
export async function suggestNested(
  term: string,
  options: SuggestOptions = {},
): Promise<Record<string, string[]>> {
  const firstLevel = await suggest(term, options);

  const nested: Record<string, string[]> = {};
  for (const suggestion of firstLevel) {
    nested[suggestion] = await suggest(suggestion, options);
  }
  return nested;
}
