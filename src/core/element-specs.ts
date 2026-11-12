/**
 * Element specifications: declarative field extraction from Play Store JSON.
 * Ported from upstream `models/element_specs.py`.
 *
 * A spec is a path into the deeply nested `ds:5` data arrays plus an optional
 * transform. Extraction never throws: a failed path or transform yields the
 * spec's fallback (or `undefined`), mirroring upstream's defensive behavior.
 */

import { nestedLookup } from "../utils/nested";
import { unescapeText, decodeHtmlEntities } from "../utils/text";
import { PLAY_STORE_BASE_URL } from "../config";

/** A path of array indices and object keys, e.g. `[1, 2, 51, 0, 1]`. */
export type SpecPath = readonly (string | number)[];

/** Optional value transform; errors are swallowed and the raw value kept. */
export type SpecTransform = (value: unknown) => unknown;

/** Extraction spec for one field. */
export interface ElementSpec {
  readonly path: SpecPath;
  readonly transform?: SpecTransform;
  /** Fallback value or spec chain used when extraction yields null. */
  readonly fallback?: ElementSpec | unknown;
}

/** Builds an {@link ElementSpec}. */
export function spec(path: SpecPath, transform?: SpecTransform, fallback?: ElementSpec | unknown): ElementSpec {
  return { path, transform, fallback };
}

/**
 * Extracts a field per its spec.
 *
 * Order of operations (faithful to upstream `ElementSpec.extract_content`):
 * 1. navigate `path`; a missing node yields `undefined`,
 * 2. apply `transform` — a throwing transform is skipped, the raw value kept,
 * 3. if the result is nullish, use `fallback` (a spec chain is re-extracted).
 */
export function extractSpec(source: unknown, element: ElementSpec): unknown {
  let result: unknown = nestedLookup(source, element.path);

  if (element.transform) {
    try {
      result = element.transform(result);
    } catch {
      // Transform failure keeps the raw value, like upstream.
    }
  }

  if ((result === null || result === undefined) && element.fallback !== undefined) {
    result = isSpec(element.fallback) ? extractSpec(source, element.fallback) : element.fallback;
  }

  return result;
}

function isSpec(value: unknown): value is ElementSpec {
  return typeof value === "object" && value !== null && "path" in value;
}

// ── App permissions ──────────────────────────────────────────────────────────

/**
 * Parses the permission tree exposed in `ds:5` into category → descriptions.
 * Ported from upstream `parse_permissions`, tolerating all known layouts.
 */
export function parsePermissions(permsData: unknown): Record<string, string[]> {
  const permissions: Record<string, string[]> = {};
  if (!permsData || !Array.isArray(permsData)) return permissions;

  try {
    if (permsData.length > 2) {
      const sections = Array.isArray(permsData[2]) ? (permsData[2] as unknown[]) : [];
      for (const section of sections) {
        if (!Array.isArray(section)) continue;
        for (const permGroup of section) {
          if (!Array.isArray(permGroup) || permGroup.length < 3) continue;

          let category: string | undefined;
          if (typeof permGroup[0] === "string") {
            category = permGroup[0];
          } else if (Array.isArray(permGroup[0]) && permGroup[0].length > 0) {
            category = typeof permGroup[0]![0] === "string" ? permGroup[0]![0] as string : "Other";
          }
          if (!category) category = "Other";

          const details: string[] = [];
          const permDetails = permGroup[2];
          if (Array.isArray(permDetails)) {
            for (const detail of permDetails) {
              if (Array.isArray(detail) && detail.length > 1) {
                if (detail[1] && typeof detail[1] === "string") details.push(detail[1]);
              } else if (typeof detail === "string") {
                details.push(detail);
              }
            }
          }

          if (details.length > 0) {
            permissions[category] = [...(permissions[category] ?? []), ...details];
          }
        }
      }

      if (sections.length > 2 && Array.isArray(sections[2])) {
        const otherPerms: string[] = [];
        for (const item of sections[2] as unknown[]) {
          if (Array.isArray(item) && item.length > 1 && typeof item[1] === "string") {
            otherPerms.push(item[1]);
          }
        }
        if (otherPerms.length > 0) {
          permissions.Other = [...(permissions.Other ?? []), ...otherPerms];
        }
      }
    } else {
      // Format 2: [[category, [...], [description1, description2]]]
      for (const item of permsData) {
        if (!Array.isArray(item) || item.length <= 2) continue;
        const category = typeof item[0] === "string" ? item[0] : "Other";
        const details: string[] = [];
        if (Array.isArray(item[2])) {
          for (const detail of item[2]) {
            if (Array.isArray(detail) && detail.length > 1 && typeof detail[1] === "string") {
              details.push(detail[1]);
            }
          }
        }
        if (details.length > 0) permissions[category] = details;
      }
    }

    for (const key of Object.keys(permissions)) {
      if (permissions[key]!.length === 0) delete permissions[key];
    }
  } catch {
    // Partial data stays partial, like upstream.
  }

  return permissions;
}

// ── App element specs ────────────────────────────────────────────────────────
// Paths ported verbatim from upstream `ElementSpecs.App`.

/** Title of the app. */
export const APP_SPECS = {
  title: spec([1, 2, 0, 0]),

  description: spec([1, 2], (s: unknown) => {
    const descText = nestedLookup(s, [72, 0, 0]) || nestedLookup(s, [72, 0, 1]);
    return descText ? unescapeText(descText as string) : undefined;
  }),

  summary: spec([1, 2, 73, 0, 1], (s: unknown) => unescapeText(s as string)),

  installs: spec([1, 2, 13, 0]),
  minInstalls: spec([1, 2, 13, 1]),
  realInstalls: spec([1, 2, 13, 2]),

  score: spec([1, 2, 51, 0, 1]),
  ratings: spec([1, 2, 51, 2, 1]),
  reviews: spec([1, 2, 51, 3, 1]),

  histogram: spec(
    [1, 2, 51, 1],
    (container: unknown) =>
      Array.isArray(container)
        ? [1, 2, 3, 4, 5].map((star) => (container[star] as unknown[])?.[1] as number)
        : undefined,
    [0, 0, 0, 0, 0],
  ),

  price: spec([1, 2, 57, 0, 0, 0, 0, 1, 0, 0], (p: unknown) =>
    typeof p === "number" ? p / 1_000_000 || 0 : p,
  ),
  free: spec([1, 2, 57, 0, 0, 0, 0, 1, 0, 0], (s: unknown) => s === 0),
  currency: spec([1, 2, 57, 0, 0, 0, 0, 1, 0, 1]),
  sale: spec([1, 2, 57, 0, 0, 0, 0, 14, 0, 0], Boolean, false),
  originalPrice: spec([1, 2, 57, 0, 0, 0, 0, 1, 1, 0], (p: unknown) =>
    typeof p === "number" && p !== 0 ? p / 1_000_000 : undefined,
  ),
  offersIAP: spec([1, 2, 19, 0], Boolean, false),
  inAppProductPrice: spec([1, 2, 19, 0]),

  developer: spec([1, 2, 68, 0]),
  developerId: spec([1, 2, 68, 1, 4, 2], (s: unknown) => {
    if (typeof s !== "string" || !s.includes("id=")) return undefined;
    return s.slice(s.indexOf("id=") + 3);
  }),
  developerEmail: spec([1, 2, 69, 1, 0]),
  developerWebsite: spec([1, 2, 69, 0, 5, 2]),
  developerAddress: spec([1, 2, 69, 4, 2, 0]),
  developerPhone: spec([1, 2, 69, 4, 3]),
  privacyPolicy: spec([1, 2, 99, 0, 5, 2]),

  genre: spec([1, 2, 79, 0, 0, 0]),
  genreId: spec([1, 2, 79, 0, 0, 2]),
  categories: spec([1, 2, 79, 0, 0, 0], (cat: unknown) => (cat ? [cat] : []), []),

  icon: spec([1, 2, 95, 0, 3, 2]),
  headerImage: spec([1, 2, 96, 0, 3, 2]),
  screenshots: spec(
    [1, 2, 78, 0],
    (container: unknown) => (Array.isArray(container) ? container.map((item) => item[3][2]) : []),
    [],
  ),
  video: spec([1, 2, 100, 0, 0, 3, 2]),
  videoImage: spec([1, 2, 100, 1, 0, 3, 2]),

  contentRating: spec([1, 2, 9, 0]),
  contentRatingDescription: spec(
    [1, 2, 9, 6, 1],
    undefined,
    spec([1, 2, 9, 2, 1], undefined, spec([1, 2, 9, 0])),
  ),

  appId: spec([1, 2, 1, 0, 0]),
  adSupported: spec([1, 2, 48], Boolean),
  containsAds: spec([1, 2, 48], Boolean, false),

  released: spec([1, 2, 10, 0]),
  updated: spec(
    [1, 2, 145, 0, 1, 0],
    undefined,
    spec(
      [1, 2, 103, "146", 0, 0],
      undefined,
      spec(
        [1, 2, 145, 0, 0],
        undefined,
        spec(
          [1, 2, 112, "146", 0, 0],
          undefined,
          spec([1, 2, 103, "146", 0, 1, 0], undefined, "Never updated"),
        ),
      ),
    ),
  ),
  version: spec([1, 2, 140, 0, 0, 0], undefined, spec([1, 2, 103, "141", 0, 0, 0], undefined, "Varies with device")),
  androidVersion: spec(
    [1, 2, 140, 1, 1, 0, 0, 1],
    undefined,
    spec(
      [1, 2, 103, "155", 1, 2],
      undefined,
      spec([1, 2, 112, "141", 1, 1, 0, 0, 0], undefined, "Varies with device"),
    ),
  ),
  maxAndroidApi: spec(
    [1, 2, 140, 1, 0, 0, 0],
    undefined,
    spec(
      [1, 2, 103, "141", 1, 0, 0, 0],
      undefined,
      spec([1, 2, 112, "141", 1, 0, 0, 0], undefined, "Varies with device"),
    ),
  ),
  minAndroidApi: spec(
    [1, 2, 140, 1, 1, 0, 0, 0],
    undefined,
    spec(
      [1, 2, 103, "141", 1, 1, 0, 0, 0],
      undefined,
      spec([1, 2, 112, "141", 1, 1, 0, 0, 0], undefined, "Varies with device"),
    ),
  ),

  permissions: spec([1, 2, 74], parsePermissions),
  dataSafety: spec([1, 2, 136], (data: unknown) => {
    if (!Array.isArray(data) || data.length <= 1 || !Array.isArray(data[1])) return [];
    return (data[1] as unknown[])
      .filter((item) => item && Array.isArray(item) && item.length > 1)
      .map((item) => (item as unknown[])[1]);
  }),

  appBundle: spec([1, 2, 77, 0]),
  whatsNew: spec([1, 2, 144, 1, 1], (x: unknown) => {
    if (typeof x !== "string" || !x) return [];
    return decodeHtmlEntities(x)
      .split("<br>")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }),
  available: spec([1, 2, 18, 0], Boolean, false),
  url: spec([1, 2, 1, 0, 0], (appId: unknown) =>
    typeof appId === "string" ? `https://play.google.com/store/apps/details?id=${appId}` : undefined,
  ),
} as const satisfies Record<string, ElementSpec>;

export type AppSpecKey = keyof typeof APP_SPECS;

// ── Cluster card element specs ────────────────────────────────────────────────
// Paths ported verbatim from upstream `ElementSpecs.Developer` (upstream ships
// the identical spec again as `ElementSpecs.Similar`): developer portfolio and
// similar-apps cluster pages share one card layout, and the paths are
// relative to each 30-slot card tuple in the cluster's app list.

/** Price in major currency units from micros; `0` when the slot is unset. */
const microsToMajor = (micros: unknown): number =>
  typeof micros === "number" && micros !== 0 ? micros / 1_000_000 : 0;

/** Cluster card fields (developer portfolios, similar apps, top charts). */
export const CLUSTER_SPECS = {
  appId: spec([0, 0]),
  title: spec([3]),
  icon: spec([1, 3, 2]),
  developer: spec([14]),
  description: spec([13, 1], (s: unknown) => unescapeText(s as string)),
  score: spec([4, 1]),
  scoreText: spec([4, 0]),
  price: spec([8, 1, 0, 0], microsToMajor),
  currency: spec([8, 1, 0, 1]),
  free: spec([8, 1, 0, 0], (micros: unknown) => micros === 0),
  url: spec([10, 4, 2], (path: unknown) =>
    typeof path === "string" && path.length > 0 ? `${PLAY_STORE_BASE_URL}${path}` : undefined,
  ),
} as const satisfies Record<string, ElementSpec>;

export type ClusterSpecKey = keyof typeof CLUSTER_SPECS;

// ── Top-chart list element specs ──────────────────────────────────────────────
// Paths ported verbatim from upstream `ElementSpecs.List`. Unlike cluster
// cards, each list entry wraps the card tuple at index 0 (`[card, …, …]`), so
// every path starts with `0`.

/** Top-chart entry fields (screenshots, genre and installs on top of cards). */
export const LIST_SPECS = {
  title: spec([0, 3]),
  appId: spec([0, 0, 0]),
  icon: spec([0, 1, 3, 2]),
  screenshots: spec(
    [0, 2],
    (container: unknown) =>
      Array.isArray(container)
        ? container
            .map((item) => nestedLookup(item, [3, 2]))
            .filter((url): url is string => typeof url === "string" && url.length > 0)
        : [],
    [],
  ),
  developer: spec([0, 14]),
  genre: spec([0, 5]),
  installs: spec([0, 15]),
  currency: spec([0, 8, 1, 0, 1]),
  price: spec([0, 8, 1, 0, 0], microsToMajor),
  free: spec([0, 8, 1, 0, 0], (micros: unknown) => micros === 0),
  description: spec([0, 13, 1], (s: unknown) => unescapeText(s as string)),
  scoreText: spec([0, 4, 0]),
  score: spec([0, 4, 1]),
  url: spec([0, 10, 4, 2], (path: unknown) =>
    typeof path === "string" && path.length > 0 ? `${PLAY_STORE_BASE_URL}${path}` : undefined,
  ),
} as const satisfies Record<string, ElementSpec>;

export type ListSpecKey = keyof typeof LIST_SPECS;
