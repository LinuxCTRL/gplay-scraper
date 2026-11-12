/**
 * Cluster-page parser: raw `ds:3` object literal → `ClusterApp[]`, plus the
 * cluster-link extraction that drives `similar()`.
 *
 * Developer portfolios (`developer()`) and similar-apps clusters
 * (`similar()`) share one card layout and {@link CLUSTER_SPECS}; `list()`
 * reuses the card model with added ranking fields.
 *
 * Layout (live-verified 2026-11):
 * - similar-apps clusters and numeric dev ids (served by `/store/apps/dev`)
 *   place the app list at `data[0][1][0][21][0]` — 50 cards for WhatsApp's
 *   cluster, 10 for Google LLC's dev page — each entry being the 30-slot
 *   card tuple itself,
 * - string dev ids (served by `/store/apps/developer`) use
 *   `data[0][1][0][22][0]` (20 cards on Google LLC's page), each entry
 *   wrapping the card tuple in a one-element list — a layout upstream's
 *   spec-only extraction silently drops (its string-id branch yields `[]`),
 * - the {@link CLUSTER_SPECS} paths are relative to the card tuple,
 * - dev pages carry only the first batch: the "More by …" continuation
 *   token next to the list (`[21][1][3][1]`) is not followed — upstream
 *   parity. Similar clusters serve a single batch too.
 */

import { parseInitDataPayload } from "../../utils/json";
import { nestedLookup } from "../../utils/nested";
import { ENDPOINTS, PLAY_STORE_BASE_URL } from "../../config";
import { CLUSTER_SPECS, extractSpec } from "../element-specs";
import type { ClusterApp } from "../../types/cluster";

/** App-list path inside `ds:3` for numeric dev ids and similar clusters. */
const CLUSTER_APPS_PATH = [0, 1, 0, 21, 0] as const;
/** App-list path inside `ds:3` for string dev ids (upstream verbatim). */
const STRING_DEVELOPER_APPS_PATH = [0, 1, 0, 22, 0] as const;

/**
 * Does this dev id select the numeric `/store/apps/dev` page? Ported from
 * upstream's `dev_id.isdigit()` check (ASCII digits only).
 */
export function isNumericDevId(devId: string): boolean {
  return /^\d+$/.test(devId);
}

/**
 * Extracts the similar-apps cluster path embedded in an app details page.
 * The href appears either as a plain quoted attribute or `&quot;`-escaped
 * inside embedded JSON; returns `undefined` when the page carries no
 * cluster link (some apps have no similar-apps section).
 */
export function extractClusterPath(html: string): string | undefined {
  const patterns = [
    /"(\/store\/apps\/collection\/cluster\?gsr=[^"]+)"/,
    /&quot;(\/store\/apps\/collection\/cluster\?gsr=[^"]+)&quot;/,
  ] as const;

  for (const pattern of patterns) {
    const match = pattern.exec(html);
    if (match?.[1] !== undefined) return match[1].replace(/&amp;/g, "&");
  }
  return undefined;
}

/** String value or `undefined` — never an empty or non-string slot. */
function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Parses one cluster card tuple into a {@link ClusterApp}.
 *
 * Upstream keeps only cards whose title extracted; the app id is
 * additionally required here because the result type carries it. Cards
 * without a details path get one built from their app id (upstream leaves
 * `url` null there).
 */
export function parseClusterCard(card: unknown): ClusterApp | undefined {
  if (!Array.isArray(card)) return undefined;

  const appId = extractSpec(card, CLUSTER_SPECS.appId);
  const title = extractSpec(card, CLUSTER_SPECS.title);
  if (typeof appId !== "string" || appId.length === 0) return undefined;
  if (typeof title !== "string" || title.length === 0) return undefined;

  const score = extractSpec(card, CLUSTER_SPECS.score);
  const price = extractSpec(card, CLUSTER_SPECS.price);
  const url = extractSpec(card, CLUSTER_SPECS.url);

  return {
    appId,
    title,
    description: asString(extractSpec(card, CLUSTER_SPECS.description)),
    icon: asString(extractSpec(card, CLUSTER_SPECS.icon)),
    developer: asString(extractSpec(card, CLUSTER_SPECS.developer)),
    score: typeof score === "number" ? score : undefined,
    scoreText: asString(extractSpec(card, CLUSTER_SPECS.scoreText)),
    price: typeof price === "number" ? price : 0,
    currency: asString(extractSpec(card, CLUSTER_SPECS.currency)),
    free: extractSpec(card, CLUSTER_SPECS.free) === true,
    url: asString(url) ?? `${PLAY_STORE_BASE_URL}${ENDPOINTS.appDetails}?id=${appId}`,
  };
}

/**
 * Selects a card tuple from a list entry. Numeric dev and similar-cluster
 * pages put cards directly in the list; string dev pages wrap each card in
 * a one-element list. Trying the entry itself first and then its first
 * child covers both layouts without positional sniffing (a wrapper's `[0][0]`
 * slot is an array, so it never parses as a card directly).
 */
function parseEntry(entry: unknown): ClusterApp | undefined {
  const direct = parseClusterCard(entry);
  if (direct !== undefined) return direct;
  return Array.isArray(entry) ? parseClusterCard(entry[0]) : undefined;
}

/** Parses the `ds:3` payload and maps the app list at `path` to cards. */
function parseAppsAt(ds3Raw: string, path: readonly number[], label: string): ClusterApp[] {
  const data = parseInitDataPayload(ds3Raw, label);

  const appsData = nestedLookup(data, path);
  if (!Array.isArray(appsData)) return [];

  const apps: ClusterApp[] = [];
  for (const entry of appsData) {
    const app = parseEntry(entry);
    if (app !== undefined) apps.push(app);
  }
  return apps;
}

/**
 * Parses a raw `ds:3` developer page dataset into its app cards.
 *
 * @param ds3Raw Object literal extracted from the page's `AF_initDataCallback`.
 * @param devId The developer id the page was fetched for — its shape selects
 *   the app-list path, mirroring upstream's `isdigit()` branch.
 * @returns Parsed app cards; `[]` when the page serves no apps.
 * @throws DataParsingError when the literal cannot be repaired/parsed.
 */
export function parseDeveloperApps(ds3Raw: string, devId: string): ClusterApp[] {
  return parseAppsAt(
    ds3Raw,
    isNumericDevId(devId) ? CLUSTER_APPS_PATH : STRING_DEVELOPER_APPS_PATH,
    "developer dataset",
  );
}

/**
 * Parses a raw `ds:3` similar-apps cluster dataset into its app cards.
 *
 * @param ds3Raw Object literal extracted from the cluster page's
 *   `AF_initDataCallback`.
 * @returns Parsed app cards; `[]` when the cluster serves no apps.
 * @throws DataParsingError when the literal cannot be repaired/parsed.
 */
export function parseSimilarApps(ds3Raw: string): ClusterApp[] {
  return parseAppsAt(ds3Raw, CLUSTER_APPS_PATH, "similar apps dataset");
}
