/**
 * Public `reviews()` method: fetches user reviews for a Play Store app.
 * Ported from upstream `ReviewsMethods` + `ReviewsScraper`.
 *
 * Reviews are served by the `oCPfdb` batchexecute RPC in batches of up to
 * 50; larger counts are collected by following the pagination token until
 * the requested count is reached, a batch comes back empty, or the token
 * runs out.
 */

import { DEFAULTS, REVIEW_SORT_IDS } from "../config";
import { InvalidInputError, ReviewsNotFoundError } from "../errors";
import type { Review } from "../types/reviews";
import type { LocaleOptions, ReviewSort } from "../types/common";
import { batchexecuteUrl, buildBatchexecuteBody } from "../core/batchexecute";
import { parseReviewsResponse, type ReviewsDataset } from "../core/parser/reviews-parser";
import { normalizeCountry, normalizeLang } from "../utils/lang-country";
import { resolveChain, type MethodBaseOptions } from "./shared";
import type { HttpClientChain } from "../http/chain";

/** Options for {@link reviews}. */
export interface ReviewsOptions extends LocaleOptions, MethodBaseOptions {
  /** Maximum number of reviews. Defaults to 100. */
  count?: number;
  /**
   * Sort order.
   * @default "NEWEST"
   */
  sort?: ReviewSort;
}

/** Tail of the RPC payload: nine null slots, upstream verbatim. */
const NINE_NULLS = [null, null, null, null, null, null, null, null, null] as const;

/**
 * Fetches user reviews for a Play Store app.
 *
 * @param appId Package id, e.g. `"com.whatsapp"`.
 * @param options Review count, sort order, locale and HTTP client overrides.
 * @returns Reviews, up to `options.count`.
 *
 * @throws InvalidInputError for empty app ids, invalid counts/sorts or
 *   malformed locale codes.
 * @throws ReviewsNotFoundError when the RPC answers HTTP 404 (no reviews
 *   for this app in this locale — usually a nonexistent app id).
 * @throws NetworkError when the request ultimately fails.
 */
export async function reviews(appId: string, options: ReviewsOptions = {}): Promise<Review[]> {
  if (typeof appId !== "string" || appId.trim() === "") {
    throw new InvalidInputError("appId must be a non-empty string");
  }
  const count = options.count ?? DEFAULTS.reviewsCount;
  if (!Number.isInteger(count) || count <= 0) {
    throw new InvalidInputError(`count must be a positive integer, got ${count}`);
  }
  const sort: ReviewSort = options.sort ?? DEFAULTS.reviewsSort;
  if (!(sort in REVIEW_SORT_IDS)) {
    throw new InvalidInputError(
      `sort must be one of ${Object.keys(REVIEW_SORT_IDS).join(", ")}, got ${JSON.stringify(sort)}`,
    );
  }

  const lang = normalizeLang(options.lang);
  const country = normalizeCountry(options.country);
  const chain = resolveChain(options.httpClient);
  const sortId = REVIEW_SORT_IDS[sort];
  const url = batchexecuteUrl({ lang, country });

  const collected: Review[] = [];
  let token: string | undefined;

  while (collected.length < count) {
    const batchCount = Math.min(DEFAULTS.reviewsBatchSize, count - collected.length);
    // Payload layout (upstream verbatim): [null, [2, sort, batchSpec, null,
    // nine nulls], [appId, 7]] — batchSpec carries the token when paginating.
    const batchSpec: unknown[] = token === undefined ? [batchCount] : [batchCount, null, token];
    const payload = [null, [2, sortId, batchSpec, null, [...NINE_NULLS]], [appId, 7]];

    let dataset: ReviewsDataset;
    try {
      const response = await chain.post(
        url,
        buildBatchexecuteBody("oCPfdb", JSON.stringify(payload)),
        { headers: { "Content-Type": "application/x-www-form-urlencoded" } },
      );
      dataset = parseReviewsResponse(response.body);
    } catch (error) {
      if (isHttpStatus(error, 404)) throw new ReviewsNotFoundError(appId, { cause: error });
      throw error;
    }

    if (dataset.reviews.length === 0) break;
    collected.push(...dataset.reviews);
    token = dataset.token;
    if (token === undefined) break;
  }

  return collected.slice(0, count);
}

function isHttpStatus(error: unknown, status: number): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: unknown }).status === status
  );
}
