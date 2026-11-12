/**
 * Result models for cluster-page methods: `developer()`, `similar()` and
 * (extended with screenshots/genre/installs) `list()`.
 *
 * Play Store cluster pages — developer portfolios, similar-apps clusters
 * and top-chart lists — share one card layout. Upstream models it with two
 * identical element specs (`Developer` and `Similar`); we keep a single
 * interface and alias it per method.
 */

/** An app card on a Play Store cluster page. */
export interface ClusterApp {
  /** Package id, e.g. `"com.google.android.apps.youtube.unplugged"`. */
  appId: string;
  /** App display name. */
  title?: string;
  /** Short description (HTML stripped, `<br>` → newlines). */
  description?: string;
  /** Icon URL (unsized). */
  icon?: string;
  /** Developer display name. */
  developer?: string;
  /** Numeric rating. */
  score?: number;
  /** Rating as displayed, e.g. `"4.2"`. */
  scoreText?: string;
  /** Price in major currency units (`0` when the card carries no price). */
  price: number;
  /** Price currency code, e.g. `"USD"`. */
  currency?: string;
  /** Whether the card's price is zero. */
  free: boolean;
  /** Canonical Play Store details URL. */
  url: string;
}

/** An app in {@link "src/methods/developer" | developer()} results. */
export type DeveloperApp = ClusterApp;

/** An app in {@link "src/methods/similar" | similar()} results. */
export type SimilarApp = ClusterApp;
