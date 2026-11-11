/**
 * Reviews parser: raw `oCPfdb` batchexecute response → `Review[]`.
 *
 * The reviews RPC answers with the standard batchexecute envelope. Its inner
 * payload is a 3-element array:
 *
 * - `inner[0]` — the review tuples,
 * - `inner[1]` — `[null, paginationToken]` (upstream reads
 *   `inner.at(-2).at(-1)`),
 * - `inner[2]` — throttling/status hints.
 *
 * Each review tuple exposes: reviewId `[0]`, userName `[1][0]`,
 * userImage `[1][1][3][2]`, score `[2]`, content `[4]`, timestamp `[5][0]`
 * (Unix seconds), thumbsUpCount `[6]`, developer reply `[9]` (unused) and
 * appVersion `[10]`.
 *
 * Unparseable responses yield an empty dataset instead of throwing (upstream
 * `handle_parsing_errors(return_empty=True)` parity).
 */

import { parseBatchexecuteResponse } from "../batchexecute";
import { nestedLookup } from "../../utils/nested";
import { unescapeText } from "../../utils/text";
import type { Review } from "../../types/reviews";

/** A parsed reviews dataset: review list plus the next-batch token. */
export interface ReviewsDataset {
  reviews: Review[];
  token?: string;
}

/** The empty dataset returned for unparseable responses. */
const EMPTY_DATASET: ReviewsDataset = { reviews: [], token: undefined };

/** Unix seconds → ISO 8601 UTC timestamp. */
function toIsoTimestamp(seconds: unknown): string | undefined {
  return typeof seconds === "number" && Number.isFinite(seconds)
    ? new Date(seconds * 1000).toISOString()
    : undefined;
}

/**
 * Parses one review tuple into a {@link Review}.
 *
 * @returns The review, or `undefined` when the tuple is unusable (not an
 *   array, or missing its review id).
 */
export function parseReview(reviewRaw: unknown): Review | undefined {
  if (!Array.isArray(reviewRaw)) return undefined;
  const reviewId = reviewRaw[0];
  if (typeof reviewId !== "string" || reviewId.length === 0) return undefined;

  const content = reviewRaw[4];
  const score = reviewRaw[2];
  const thumbsUpCount = reviewRaw[6];
  const appVersion = reviewRaw[10];

  return {
    reviewId,
    userName: nestedLookup(reviewRaw, [1, 0]) as string | undefined,
    userImage: nestedLookup(reviewRaw, [1, 1, 3, 2]) as string | undefined,
    content: typeof content === "string" ? unescapeText(content) : undefined,
    score: typeof score === "number" ? score : undefined,
    thumbsUpCount: typeof thumbsUpCount === "number" ? thumbsUpCount : undefined,
    at: toIsoTimestamp(nestedLookup(reviewRaw, [5, 0])),
    appVersion: typeof appVersion === "string" ? appVersion : undefined,
  };
}

/**
 * Parses a full `oCPfdb` batchexecute response body: reviews at `inner[0]`
 * and the pagination token at `inner.at(-2).at(-1)`.
 *
 * @returns An empty dataset (no reviews, no token) when the body is not a
 *   usable reviews response — matching upstream's swallow-and-stop behavior.
 */
export function parseReviewsResponse(body: string): ReviewsDataset {
  let entries;
  try {
    entries = parseBatchexecuteResponse(body);
  } catch {
    return EMPTY_DATASET;
  }

  const entry = entries.find((e) => e.rpcId === "oCPfdb") ?? entries[0];
  const payload = entry?.payload;
  if (!Array.isArray(payload) || payload.length === 0) return EMPTY_DATASET;

  // Reviews: inner[0] (upstream also treats an empty first element as "no more").
  const rawReviews = payload[0];
  if (!Array.isArray(rawReviews) || rawReviews.length === 0) return EMPTY_DATASET;
  const reviews = rawReviews
    .map((raw) => parseReview(raw))
    .filter((review): review is Review => review !== undefined);

  // Pagination token: inner.at(-2).at(-1), kept only when it is a plain
  // string (upstream breaks the loop on missing or non-string tokens).
  const tokenRow = payload.length >= 2 ? payload[payload.length - 2] : undefined;
  const tokenCandidate = Array.isArray(tokenRow) ? tokenRow[tokenRow.length - 1] : undefined;
  const token = typeof tokenCandidate === "string" && tokenCandidate.length > 0 ? tokenCandidate : undefined;

  return { reviews, token };
}
