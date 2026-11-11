/**
 * Result model for `reviews()` — a single user review of a Play Store app.
 *
 * Field names mirror upstream review output so data migrated from the Python
 * library maps 1:1.
 */

/** A single user review. */
export interface Review {
  /** Review id (UUID-ish string assigned by Google). */
  reviewId: string;
  /** Reviewer display name. */
  userName?: string;
  /** Reviewer avatar URL (upstream leaves `null` when absent). */
  userImage?: string;
  /** Review text (HTML stripped, entities decoded). */
  content?: string;
  /** Star rating, 1–5. */
  score?: number;
  /** Helpful-vote count. */
  thumbsUpCount?: number;
  /** Review timestamp, ISO 8601 UTC (e.g. `"2026-11-11T18:24:47.000Z"`). */
  at?: string;
  /** App version the review was written against, e.g. `"2.26.43.76"`. */
  appVersion?: string;
}
