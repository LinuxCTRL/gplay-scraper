/**
 * Live smoke tests — opt-in via `GPLAY_LIVE=1 bun test`.
 *
 * Verifies real-network behavior of the MVP surface against the live Play
 * Store (recorded fixtures cover the parsing logic offline). Skipped by
 * default so CI stays hermetic.
 *
 * Covers the MVP acceptance criteria:
 * 1. app() returns a fully populated AppInfo,
 * 2. search() returns the requested count with complete cards,
 * 3. reviews() paginates and stops gracefully when fewer reviews exist,
 * 4. rate limiting observably delays consecutive requests,
 * 5. missing apps throw AppNotFoundError (not a parse error),
 * 6. suggest()/suggestNested(), developer(), similar(), list() and the facade
 *    round-trip live.
 */

import { describe, expect, test } from "bun:test";
import { app, search, reviews, suggest, suggestNested, developer, similar, list, GPlayScraper } from "../src/index";
import { AppNotFoundError, DeveloperNotFoundError } from "../src/errors";
import type { AppInfo } from "../src/types/app";

/** Small published app with far fewer than 500 reviews. */
const SMALL_APP_ID = "com.aerilys.clovis.fantasy.darakor";

/** Counts populated data points: top-level fields + histogram slots + permission groups. */
function populatedFieldCount(info: AppInfo): number {
  const topLevel = Object.values(info).filter((value) => {
    if (value === undefined || value === null || value === "") return false;
    if (Array.isArray(value)) return value.length > 0;
    return true;
  }).length;
  const histogramSlots = info.histogram?.length ?? 0;
  const permissionGroups = Object.keys(info.permissions ?? {}).length;
  return topLevel + histogramSlots + permissionGroups;
}

describe.skipIf(!process.env.GPLAY_LIVE)("live smoke tests", () => {
  test("app() returns a fully populated AppInfo", async () => {
    const info = await app("com.whatsapp");

    expect(info.appId).toBe("com.whatsapp");
    expect(info.title).toBe("WhatsApp");
    expect(info.developer).toBe("WhatsApp LLC");
    expect(populatedFieldCount(info)).toBeGreaterThanOrEqual(60);
    expect(info.histogram).toBeDefined();
    expect(info.histogram!.length).toBe(5); // 1★..5★ counts
    expect(info.histogram!.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(info.permissions).toBeDefined();
    expect(Object.keys(info.permissions!).length).toBeGreaterThan(5);
    expect(info.screenshots!.length).toBeGreaterThan(3);
    expect(info.score!).toBeGreaterThan(3);
    expect(info.free).toBe(true);
    expect(info.appId).toBe("com.whatsapp");
  });

  test("app() throws AppNotFoundError for a nonexistent app", async () => {
    await expect(app("com.nonexistent.app.xyz")).rejects.toBeInstanceOf(AppNotFoundError);
  });

  test("search() returns the requested count with complete cards", async () => {
    const apps = await search("fitness tracker", { count: 20 });

    expect(apps.length).toBe(20);
    // Every card carries the identifying core.
    for (const result of apps) {
      expect(result.appId).toMatch(/^[\w.]+$/);
      expect(result.url).toContain("https://play.google.com/store/apps/details?id=");
      expect(typeof result.free).toBe("boolean");
    }
    // The first card exposes the full SearchApp field set.
    const first = apps[0]!;
    expect(first.title).toBeTruthy();
    expect(first.summary).toBeTruthy();
    expect(first.developer).toBeTruthy();
    expect(first.icon).toStartWith("https://");
    expect(first.scoreText).toBeTruthy();
    expect(typeof first.score).toBe("number");
    expect(typeof first.price).toBe("number");
    expect(first.currency).toBeTruthy();
    expect(first.genre).toBeTruthy();
    expect(first.installs).toBeTruthy();
  });

  test("reviews() returns the requested count, newest first", async () => {
    const result = await reviews("com.whatsapp", { count: 50, sort: "NEWEST" });

    expect(result.length).toBe(50);
    let previousAt = Number.POSITIVE_INFINITY;
    for (const review of result) {
      expect(review.reviewId).toMatch(/^[0-9a-f-]{10,}$/);
      expect(review.score!).toBeGreaterThanOrEqual(1);
      expect(review.score!).toBeLessThanOrEqual(5);
      expect(new Date(review.at!).toString()).not.toBe("Invalid Date");
      // NEWEST sort: timestamps are non-increasing.
      const at = Date.parse(review.at!);
      expect(at).toBeLessThanOrEqual(previousAt);
      previousAt = at;
    }
  });

  test("reviews() stops gracefully when fewer reviews exist", async () => {
    // Small app: ~30 reviews in total; requesting 500 must not throw.
    const result = await reviews(SMALL_APP_ID, { count: 500 });

    expect(result.length).toBeGreaterThan(0);
    expect(result.length).toBeLessThanOrEqual(500);
  });

  test("GPlayScraper facade shares HTTP wiring and rate limiting across calls", async () => {
    const scraper = new GPlayScraper({ rateLimitDelayMs: 250 });
    const first = await scraper.app("com.whatsapp");
    const startedAt = Date.now();
    await scraper.search("podcast player", { count: 5 });
    const elapsed = Date.now() - startedAt;

    expect(first.title).toBe("WhatsApp");
    // The second call waits for the shared rate limiter (~250ms).
    expect(elapsed).toBeGreaterThanOrEqual(225);
  });

  test("suggest() returns related search terms", async () => {
    const suggestions = await suggest("fitness");

    expect(suggestions.length).toBeGreaterThan(2);
    expect(suggestions.length).toBeLessThanOrEqual(5);
    expect(suggestions[0]!.toLowerCase()).toContain("fitness");
    for (const term of suggestions) {
      expect(typeof term).toBe("string");
      expect(term.length).toBeGreaterThan(0);
    }
  });

  test("suggest() returns [] for gibberish terms and localizes", async () => {
    const none = await suggest("zzqqxxyy qqwrtz nonexistent");
    expect(none).toEqual([]);

    const french = await suggest("muscu", { lang: "fr", country: "fr" });
    expect(french.length).toBeGreaterThan(2);
    expect(french.some((term) => term.startsWith("musculation"))).toBe(true);
  });

  test("suggestNested() fetches suggestions for each suggestion", async () => {
    const nested = await suggestNested("fitness", { count: 2 });

    const keys = Object.keys(nested);
    expect(keys.length).toBe(2);
    for (const [term, subs] of Object.entries(nested)) {
      expect(typeof term).toBe("string");
      expect(Array.isArray(subs)).toBe(true);
      expect(subs.length).toBeGreaterThan(0);
    }
  });

  test("developer() parses a numeric dev portfolio", async () => {
    const apps = await developer("5700313618786177705");

    expect(apps.length).toBeGreaterThan(0);
    const first = apps[0]!;
    expect(first.appId).toMatch(/^[\w.]+$/);
    expect(first.title).toBeTruthy();
    expect(first.developer).toBe("Google LLC");
    expect(first.url).toContain("https://play.google.com/store/apps/details?id=");
    expect(typeof first.price).toBe("number");
    expect(typeof first.free).toBe("boolean");
    expect(first.scoreText).toMatch(/^\d\.\d$/);
  });

  test("developer() resolves a string dev id (wrapped-card layout)", async () => {
    const apps = await developer("Google LLC", { count: 5 });

    expect(apps.length).toBe(5);
    for (const app of apps) {
      expect(app.appId).toBeTruthy();
      expect(app.title).toBeTruthy();
      expect(app.developer).toBe("Google LLC");
    }
  });

  test("developer() maps a missing developer to DeveloperNotFoundError", async () => {
    await expect(developer("9999999999999999999")).rejects.toBeInstanceOf(DeveloperNotFoundError);
  });

  test("similar() follows the app's cluster link and parses its cards", async () => {
    const apps = await similar("com.whatsapp");

    expect(apps.length).toBeGreaterThan(10);
    const first = apps[0]!;
    expect(first.appId).toMatch(/^[\w.]+$/);
    expect(first.title).toBeTruthy();
    expect(first.developer).toBeTruthy();
    expect(first.url).toContain("https://play.google.com/store/apps/details?id=");
    expect(first.icon).toStartWith("https://");
    expect(typeof first.score).toBe("number");
    expect(first.scoreText).toMatch(/^\d\.\d$/);
    expect(typeof first.price).toBe("number");
    expect(typeof first.free).toBe("boolean");
    for (const app of apps.slice(0, 10)) {
      expect(app.appId).toBeTruthy();
      expect(app.title).toBeTruthy();
    }
  });

  test("similar() respects count and maps missing apps to AppNotFoundError", async () => {
    expect(await similar("com.whatsapp", { count: 5 })).toHaveLength(5);
    await expect(similar("com.example.definitely.missing")).rejects.toBeInstanceOf(AppNotFoundError);
  });

  test("list() parses the default TOP_FREE/APPLICATION chart", async () => {
    const apps = await list("TOP_FREE", { count: 10 });

    expect(apps).toHaveLength(10);
    const first = apps[0]!;
    expect(first.appId).toMatch(/^[\w.]+$/);
    expect(first.title).toBeTruthy();
    expect(first.developer).toBeTruthy();
    expect(first.url).toContain("https://play.google.com/store/apps/details?id=");
    expect(first.icon).toStartWith("https://");
    expect(first.screenshots.length).toBeGreaterThan(0);
    expect(first.genre).toBeTruthy();
    expect(first.installs).toBeTruthy();
    expect(typeof first.score).toBe("number");
    expect(first.scoreText).toMatch(/^\d\.\d$/);
    expect(typeof first.price).toBe("number");
    expect(typeof first.free).toBe("boolean");
    expect(apps[0]!.free).toBe(true);
  });

  test("list() maps TOP_PAID to a paid chart and normalizes category casing", async () => {
    const paid = await list("TOP_PAID", { category: "game", count: 3 });

    expect(paid).toHaveLength(3);
    for (const app of paid) {
      expect(app.appId).toBeTruthy();
      expect(app.title).toBeTruthy();
      expect(app.free).toBe(false);
      expect(app.price).toBeGreaterThan(0);
      expect(app.currency).toBeTruthy();
    }
  });

  test("list() supports the TOP_GROSSING collection", async () => {
    const apps = await list("TOP_GROSSING", { category: "SOCIAL", count: 2 });

    expect(apps).toHaveLength(2);
    expect(apps[0]!.appId).toBeTruthy();
    expect(apps[0]!.title).toBeTruthy();
  });
});
