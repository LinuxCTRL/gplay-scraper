/**
 * Cluster-page parser tests against the frozen ds:3 fixtures — developer
 * portfolios (Google LLC, en/US; numeric and string id pages) and a
 * similar-apps cluster (WhatsApp, en/US) — plus synthetic cards for layouts
 * the live fixtures do not carry (paid apps, missing slots).
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { DataParsingError } from "../src/errors";
import { extractInitDataCallback } from "../src/utils/init-data";
import { parseInitDataPayload } from "../src/utils/json";
import { nestedLookup } from "../src/utils/nested";
import {
  extractClusterPath,
  isNumericDevId,
  parseClusterCard,
  parseDeveloperApps,
  parseSimilarApps,
} from "../src/core/parser/cluster-parser";

/** Extracts the raw `ds:3` object literal from a fixture page. */
async function ds3Of(fixture: string): Promise<string> {
  const raw = extractInitDataCallback(await loadFixture(fixture), "ds:3");
  if (raw === undefined) throw new Error(`no ds:3 payload in ${fixture}`);
  return raw;
}

/**
 * Builds a sparse cluster card tuple with the given slot overrides. Defaults
 * to a minimal valid free card: app id at `[0][0]` and title at `[3]`.
 */
function card(overrides: Record<number, unknown> = {}): unknown[] {
  const tuple: unknown[] = [];
  tuple[0] = ["com.example.app", 7];
  tuple[3] = "Example App";
  for (const [index, value] of Object.entries(overrides)) {
    tuple[Number(index)] = value;
  }
  return tuple;
}

describe("parseDeveloperApps (numeric page fixture)", () => {
  test("parses Google LLC's 10 apps with the full card model", async () => {
    const apps = parseDeveloperApps(await ds3Of("developer-numeric.html.gz"), "5700313618786177705");

    expect(apps).toHaveLength(10);
    const first = apps[0]!;
    expect(first.appId).toBe("com.google.android.apps.youtube.unplugged");
    expect(first.title).toBe("YouTube TV: Live TV & more");
    expect(first.developer).toBe("Google LLC");
    expect(first.url).toBe(
      "https://play.google.com/store/apps/details?id=com.google.android.apps.youtube.unplugged",
    );
    expect(first.icon).toStartWith("https://play-lh.googleusercontent.com/");
    expect(first.score).toBeGreaterThan(0);
    expect(first.scoreText).toMatch(/^\d\.\d$/);
    expect(first.price).toBe(0);
    expect(first.free).toBe(true);
    expect(first.currency).toBe("USD");
    expect(typeof first.description).toBe("string");
    expect(first.description!.length).toBeGreaterThan(20);
    expect(first.description).not.toContain("<br>");
  });

  test("every card exposes the typed core fields", async () => {
    const apps = parseDeveloperApps(await ds3Of("developer-numeric.html.gz"), "5700313618786177705");

    for (const app of apps) {
      expect(typeof app.appId).toBe("string");
      expect(typeof app.title).toBe("string");
      expect(typeof app.url).toBe("string");
      expect(app.url).toStartWith("https://play.google.com/store/apps/details?id=");
      expect(typeof app.free).toBe("boolean");
      expect(typeof app.price).toBe("number");
    }
  });

  test("numeric-page entries are card tuples themselves (layout pin)", async () => {
    const data = parseInitDataPayload(await ds3Of("developer-numeric.html.gz"), "test");
    const list = nestedLookup(data, [0, 1, 0, 21, 0]) as unknown[];

    expect(list).toHaveLength(10);
    const entry = list[0] as unknown[];
    expect(entry).toHaveLength(30);
    expect(nestedLookup(entry, [0, 0])).toBe("com.google.android.apps.youtube.unplugged");
    expect(nestedLookup(entry, [3])).toBe("YouTube TV: Live TV & more");
  });
});

describe("parseDeveloperApps (string page fixture)", () => {
  test("unwraps one-element card wrappers → 20 apps", async () => {
    const apps = parseDeveloperApps(await ds3Of("developer-string.html.gz"), "Google LLC");

    expect(apps).toHaveLength(20);
    expect(apps[0]!.appId).toBe("com.android.chrome");
    expect(apps[0]!.title).toBe("Google Chrome");
    expect(apps[0]!.developer).toBe("Google LLC");
    expect(apps[0]!.url).toBe("https://play.google.com/store/apps/details?id=com.android.chrome");
    for (const app of apps) {
      expect(typeof app.appId).toBe("string");
      expect(typeof app.title).toBe("string");
    }
  });

  test("string-page entries wrap the card tuple (layout pin)", async () => {
    const data = parseInitDataPayload(await ds3Of("developer-string.html.gz"), "test");
    const list = nestedLookup(data, [0, 1, 0, 22, 0]) as unknown[];

    expect(list).toHaveLength(20);
    const entry = list[0] as unknown[];
    expect(entry).toHaveLength(1); // wrapper
    expect((entry[0] as unknown[]).length).toBe(30); // card tuple
    expect(nestedLookup(entry, [0, 0, 0])).toBe("com.android.chrome");
    expect(nestedLookup(entry, [0, 3])).toBe("Google Chrome");
  });

  test("the id shape selects the app-list path strictly", async () => {
    // A numeric id against the string-page dataset finds the numeric path
    // (absent here) instead of cross-reading the string list.
    expect(parseDeveloperApps(await ds3Of("developer-string.html.gz"), "5700313618786177705")).toEqual([]);
    expect(parseDeveloperApps(await ds3Of("developer-numeric.html.gz"), "Google LLC")).toEqual([]);
  });
});

describe("parseClusterCard (synthetic cards)", () => {
  test("maps a paid card's micros price and currency", () => {
    const app = parseClusterCard(card({ 8: [null, [[2_990_000, "USD"]]] }))!;

    expect(app.price).toBeCloseTo(2.99, 5);
    expect(app.currency).toBe("USD");
    expect(app.free).toBe(false);
  });

  test("a missing price slot yields price 0 and free false (upstream parity)", () => {
    const app = parseClusterCard(card())!;

    expect(app.price).toBe(0);
    expect(app.free).toBe(false);
    expect(app.currency).toBeUndefined();
  });

  test("zero micros yields a free card", () => {
    const app = parseClusterCard(card({ 8: [null, [[0, "EUR"]]] }))!;

    expect(app.price).toBe(0);
    expect(app.currency).toBe("EUR");
    expect(app.free).toBe(true);
  });

  test("builds the url from the details path, or from the app id when absent", () => {
    const withPath = parseClusterCard(
      card({ 10: [null, null, null, null, [null, null, "/store/apps/details?id=com.example.app"]] }),
    )!;
    expect(withPath.url).toBe("https://play.google.com/store/apps/details?id=com.example.app");

    expect(parseClusterCard(card())!.url).toBe("https://play.google.com/store/apps/details?id=com.example.app");
  });

  test("unescapes description markup", () => {
    const app = parseClusterCard(card({ 13: [null, "Line one<br>Line two &amp; more"] }))!;

    expect(app.description).toBe("Line one\nLine two & more");
  });

  test("drops cards without an app id or a title (upstream keeps only titled cards)", () => {
    expect(parseClusterCard(card({ 0: [null, 7] }))).toBeUndefined();
    expect(parseClusterCard(card({ 0: ["", 7] }))).toBeUndefined();
    expect(parseClusterCard(card({ 3: null }))).toBeUndefined();
    expect(parseClusterCard(card({ 3: "" }))).toBeUndefined();
    expect(parseClusterCard(undefined)).toBeUndefined();
    expect(parseClusterCard("not a card")).toBeUndefined();
    expect(parseClusterCard({})).toBeUndefined();
  });

  test("non-numeric score slots are dropped rather than mistyped", () => {
    const app = parseClusterCard(card({ 4: ["not available", "not a number"] }))!;
    expect(app.score).toBeUndefined();
    expect(app.scoreText).toBe("not available");
  });
});

describe("parseDeveloperApps (edge cases)", () => {
  test("isNumericDevId follows upstream's isdigit() branch (ASCII digits only)", () => {
    expect(isNumericDevId("5700313618786177705")).toBe(true);
    expect(isNumericDevId("Google LLC")).toBe(false);
    expect(isNumericDevId("Google+LLC")).toBe(false);
    expect(isNumericDevId("123abc")).toBe(false);
    expect(isNumericDevId("")).toBe(false);
  });

  test("throws DataParsingError for an unparseable literal", () => {
    expect(() => parseDeveloperApps("no data here at all", "Google LLC")).toThrowError(DataParsingError);
  });

  test("returns [] when the app list is absent", () => {
    const raw = "{key: 'ds:3', hash: '1', data:[null, [null, [null]]]}";
    expect(parseDeveloperApps(raw, "Google LLC")).toEqual([]);
    expect(parseDeveloperApps(raw, "5700313618786177705")).toEqual([]);
  });
});

describe("parseSimilarApps (cluster fixture)", () => {
  test("parses WhatsApp's 50 similar apps with the full card model", async () => {
    const apps = parseSimilarApps(await ds3Of("similar.html.gz"));

    expect(apps).toHaveLength(50);
    const first = apps[0]!;
    expect(first.appId).toBe("com.google.android.apps.messaging");
    expect(first.title).toBe("Google Messages");
    expect(first.developer).toBe("Google LLC");
    expect(first.url).toBe(
      "https://play.google.com/store/apps/details?id=com.google.android.apps.messaging",
    );
    expect(first.icon).toStartWith("https://play-lh.googleusercontent.com/");
    expect(first.score).toBeGreaterThan(0);
    expect(first.scoreText).toMatch(/^\d\.\d$/);
    expect(first.price).toBe(0);
    expect(first.free).toBe(true);
    expect(first.currency).toBe("USD");
    expect(typeof first.description).toBe("string");
    expect(first.description!.length).toBeGreaterThan(20);

    const last = apps.at(-1)!;
    expect(last.appId).toBe("jp.naver.line.android");
    expect(last.title).toBe("LINE: Calls & Messages");
  });

  test("every card exposes the typed core fields", async () => {
    const apps = parseSimilarApps(await ds3Of("similar.html.gz"));

    for (const app of apps) {
      expect(typeof app.appId).toBe("string");
      expect(typeof app.title).toBe("string");
      expect(typeof app.url).toBe("string");
      expect(app.url).toStartWith("https://play.google.com/store/apps/details?id=");
      expect(typeof app.price).toBe("number");
      expect(typeof app.free).toBe("boolean");
    }
  });

  test("cluster entries are card tuples directly (layout pin)", async () => {
    const data = parseInitDataPayload(await ds3Of("similar.html.gz"), "test");
    const list = nestedLookup(data, [0, 1, 0, 21, 0]) as unknown[];

    expect(list).toHaveLength(50);
    const entry = list[0] as unknown[];
    expect(entry.length).toBeGreaterThanOrEqual(29);
    expect(nestedLookup(entry, [0, 0])).toBe("com.google.android.apps.messaging");
    expect(nestedLookup(entry, [3])).toBe("Google Messages");
  });

  test("throws DataParsingError for an unparseable literal", () => {
    expect(() => parseSimilarApps("no data here at all")).toThrowError(DataParsingError);
  });

  test("returns [] when the cluster serves no app list", () => {
    const raw = "{key: 'ds:3', hash: '1', data:[null, [null, [null]]]}";
    expect(parseSimilarApps(raw)).toEqual([]);
  });
});

describe("extractClusterPath", () => {
  test("finds the plain quoted cluster link on the app fixture", async () => {
    const path = extractClusterPath(await loadFixture("app.html.gz"));

    expect(path).toStartWith("/store/apps/collection/cluster?gsr=");
    expect(path).toContain(":S:");
    expect(path).not.toContain("&amp;");
  });

  test("decodes &quot; wrappers and &amp; entities", () => {
    const html = `<a href=&quot;/store/apps/collection/cluster?gsr=abc&amp;hl=en&quot;>similar</a>`;

    expect(extractClusterPath(html)).toBe("/store/apps/collection/cluster?gsr=abc&hl=en");
  });

  test("returns undefined when the page carries no cluster link", () => {
    expect(extractClusterPath("<html><body>no similar apps</body></html>")).toBeUndefined();
    expect(extractClusterPath("")).toBeUndefined();
  });
});
