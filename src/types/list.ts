/**
 * Result model for top-chart {@link "src/methods/list" | list()} results.
 *
 * List entries share the cluster card layout and add chart-specific fields
 * (screenshots, genre, installs). Upstream models it as `ElementSpecs.List`
 * on top of the same card tuple.
 */

import type { ClusterApp } from "./cluster";

/** An app in top-chart {@link "src/methods/list" | list()} results. */
export interface ListApp extends ClusterApp {
  /** Screenshot URLs in source order. */
  screenshots: string[];
  /** Store category/genre as displayed, e.g. `"Productivity"`. */
  genre?: string;
  /** Install count as displayed, e.g. `"10,000,000+"`. */
  installs?: string;
}
