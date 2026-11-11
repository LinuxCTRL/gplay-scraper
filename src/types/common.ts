/**
 * Shared types used across all method groups.
 */

/** Image size variant for Play Store image URLs (`=w512`, `=w1024`, …). */
export type ImageSize = "SMALL" | "MEDIUM" | "LARGE" | "ORIGINAL";

/** Review sort orders accepted by {@link "src/methods/reviews"}. */
export type ReviewSort = "NEWEST" | "RELEVANT" | "RATING";

/** Top chart collections. */
export type Collection = "TOP_FREE" | "TOP_PAID" | "TOP_GROSSING";

/** Localization options shared by every public method. */
export interface LocaleOptions {
  /**
   * Language code (`hl`), e.g. `"en"`, `"pt-BR"`.
   * @default "en"
   */
  lang?: string;
  /**
   * Country code (`gl`), e.g. `"us"`, `"de"`.
   * @default "us"
   */
  country?: string;
}
