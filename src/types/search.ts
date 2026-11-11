/**
 * Result model for `search()` — a Play Store search result card.
 *
 * Field names mirror upstream search output so data migrated from the Python
 * library maps 1:1. `genre` and `installs` are additions available in the
 * modern result cards.
 */

/** A single app in search results. */
export interface SearchApp {
  /** Package id, e.g. `"com.whatsapp"`. */
  appId: string;
  /** App display name. */
  title?: string;
  /** Short tagline under the title (HTML stripped). */
  summary?: string;
  /** Developer display name. */
  developer?: string;
  /** Icon URL (unsized). */
  icon?: string;
  /** Canonical Play Store details URL. */
  url: string;
  /** Rating as displayed, e.g. `"4.6"`. */
  scoreText?: string;
  /** Numeric rating. */
  score?: number;
  /** Price in major currency units (`0` for free). */
  price?: number;
  /** Price currency code, e.g. `"USD"`. */
  currency?: string;
  /** Whether the app is free. */
  free: boolean;
  /** Primary category, e.g. `"Health & Fitness"` (not on featured cards). */
  genre?: string;
  /** Installs as displayed, e.g. `"100,000,000+"` (not on featured cards). */
  installs?: string;
}

/** Price filter for search. */
export type SearchPrice = "all" | "free" | "paid";
