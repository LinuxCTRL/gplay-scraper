/**
 * App parser tests against the frozen com.whatsapp fixture.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { extractInitDataCallback } from "../src/utils/init-data";
import {
  applyRatingFallback,
  finalizeAppData,
  missingRatingFields,
  parseAppData,
  parseDs5Payload,
  type RawDetails,
} from "../src/core/parser/app-parser";
import { DataParsingError } from "../src/errors";

/** Loads the fixture's raw ds:5 object literal. */
async function loadDs5Raw(): Promise<string> {
  const html = await loadFixture("app.html.gz");
  const raw = extractInitDataCallback(html, "ds:5");
  expect(raw).toBeDefined();
  return raw!;
}

/** Parses the fixture once per assertion group. */
async function parseFixture(appId = "com.whatsapp"): Promise<RawDetails> {
  return parseAppData(await loadDs5Raw(), { appId });
}

describe("parseAppData (fixture)", () => {
  test("extracts identity, category and developer fields", async () => {
    const details = await parseFixture();

    expect(details.title).toBe("WhatsApp");
    expect(details.appId).toBe("com.whatsapp");
    expect(details.summary).toBe("Simple. Reliable. Private.");
    expect(details.genre).toBe("Communication");
    expect(details.genreId).toBe("COMMUNICATION");
    expect(details.developer).toBe("WhatsApp LLC");
    expect(details.developerEmail).toBe("android@support.whatsapp.com");
    expect(details.developerWebsite).toBe("http://www.whatsapp.com/");
    expect(details.developerAddress).toContain("Menlo Park");
    expect(details.developerPhone).toBe("+1 650-853-1300");
    expect(details.privacyPolicy).toContain("whatsapp.com");
    expect(details.contentRating).toBe("Everyone");
    expect(details.available).toBe(true);
  });

  test("extracts install counts and ratings", async () => {
    const details = await parseFixture();

    expect(details.installs).toBe("10,000,000,000+");
    expect(details.minInstalls).toBe(10_000_000_000);
    expect(details.realInstalls).toBe(12_492_806_575);
    expect(details.score).toBeCloseTo(4.62, 2);
    expect(details.ratings).toBe(247_567_134);
    expect(details.reviews).toBe(1_941_942);
    expect(details.histogram).toEqual([10_661_507, 3_438_058, 9_013_103, 22_114_251, 202_340_161]);
    expect(missingRatingFields(details)).toEqual([]);
  });

  test("extracts pricing for a free app", async () => {
    const details = await parseFixture();

    expect(details.price).toBe(0);
    expect(details.currency).toBe("USD");
    expect(details.free).toBe(true);
    expect(details.offersIAP).toBe(true);
    expect(details.sale).toBe(false);
  });

  test("extracts description with HTML unescaped", async () => {
    const details = await parseFixture();
    const description = details.description as string;

    expect(description).toContain("WhatsApp from Meta");
    expect(description).not.toContain("<br>");
  });

  test("sizes images per the assets option", async () => {
    const defaultDetails = await parseFixture();
    expect(defaultDetails.icon).toMatch(/=w1024$/);
    expect((defaultDetails.screenshots as string[]).every((url) => url.endsWith("=w1024"))).toBe(true);

    const originalDetails = await parseAppData(await loadDs5Raw(), { appId: "com.whatsapp", assets: "ORIGINAL" });
    expect(originalDetails.icon).toMatch(/=w9999$/);
    expect((originalDetails.screenshots as string[]).length).toBeGreaterThan(5);
    expect(originalDetails.headerImage).toMatch(/=w9999$/);
  });

  test("parses permissions into categories", async () => {
    const details = await parseFixture();
    const permissions = details.permissions as Record<string, string[]>;

    expect(Object.keys(permissions)).toContain("Camera");
    expect(permissions.Other?.length).toBeGreaterThan(0);
  });

  test("parses data safety and changelog", async () => {
    const details = await parseFixture();

    expect((details.dataSafety as string[]).length).toBeGreaterThan(1);
    expect(Array.isArray(details.whatsNew)).toBe(true);
  });

  test("detects the publisher country from contact info", async () => {
    const details = await parseFixture();
    expect(details.publisherCountry).toBe("United States");
  });
});

describe("finalizeAppData (fixture)", () => {
  test("computes install-rate metrics from a fixed date", async () => {
    const details = await parseFixture();
    const info = finalizeAppData(details, new Date("2026-11-11T00:00:00Z"));

    // WhatsApp was released Oct 18, 2010 → 5868 days before Nov 11, 2026.
    expect(info.appAgeDays).toBe(5868);
    expect(info.appUrl).toBe("https://play.google.com/store/apps/details?id=com.whatsapp");
    expect(info.installs).toBe("10,000,000,000+");
    expect(info.minInstalls).toBe(10_000_000_000);
    expect(info.dailyInstalls).toBe(1_704_158);
    expect(info.monthlyInstalls).toBeGreaterThan(50_000_000);
    expect(info.lastUpdated).toBe("Nov 7, 2026");
    expect(info.version).toBe("Varies with device");
  });
});

describe("parseDs5Payload", () => {
  test("repairs and parses a ds:5 literal, returning the data array", () => {
    const data = parseDs5Payload(`{key: 'ds:5', hash: '1', data:[null, [null, [["T"]]]]}`);
    expect(data).toEqual([null, [null, [["T"]]]]);
  });

  test("throws DataParsingError for hopeless payloads", () => {
    expect(() => parseDs5Payload("no data here at all")).toThrow(DataParsingError);
  });
});

describe("rating fallback", () => {
  /** Minimal synthetic ds:5 with optional rating fields. */
  function syntheticDs5(withRatings: boolean): string {
    const inner: unknown[] = [];
    inner[0] = ["Fake App"]; // [1,2,0,0]
    inner[1] = [["com.fake.app", 7]]; // [1,2,1,0,0]
    if (withRatings) {
      inner[10] = ["Jan 1, 2020"]; // released
      inner[51] = [
        ["4.5", 4.5], // score at [1,2,51,0,1]
        [null, [null, 10], [null, 20], [null, 30], [null, 40], [null, 50]], // histogram
        [null, 1234], // ratings at [1,2,51,2,1]
        [null, 12], // reviews at [1,2,51,3,1]
      ];
    }
    // data[1][2] must hold the inner array for the [1, 2, …] spec paths.
    return `{key: 'ds:5', hash: '1', data:${JSON.stringify([null, [null, null, inner]])}}`;
  }

  test("missingRatingFields detects absent ratings", async () => {
    const details = parseAppData(syntheticDs5(false), { appId: "com.fake.app" });
    expect(missingRatingFields(details).sort()).toEqual(["histogram", "ratings", "released", "reviews", "score"]);
  });

  test("applyRatingFallback refills missing fields from a second dataset", () => {
    const details = parseAppData(syntheticDs5(false), { appId: "com.fake.app" });
    applyRatingFallback(details, syntheticDs5(true));

    expect(details.score).toBe(4.5);
    expect(details.ratings).toBe(1234);
    expect(details.reviews).toBe(12);
    expect(details.histogram).toEqual([10, 20, 30, 40, 50]);
    expect(details.released).toBe("Jan 1, 2020");
  });

  test("applyRatingFallback is a no-op when nothing is missing", () => {
    const details = parseAppData(syntheticDs5(true), { appId: "com.fake.app" });
    const before = { ...details };
    applyRatingFallback(details, syntheticDs5(false));
    expect(details).toEqual(before);
  });

  test("applyRatingFallback swallows unparseable fallback datasets", () => {
    const details = parseAppData(syntheticDs5(false), { appId: "com.fake.app" });
    expect(() => applyRatingFallback(details, "not json")).not.toThrow();
    expect(details.score).toBeUndefined();
  });
});

describe("zero-fills for missing aggregates", () => {
  test("unavailable metrics default to 0", () => {
    const details = parseAppData(`{key: 'ds:5', data:[null, [null, [["No Metrics"]]]]}`, {
      appId: "com.empty.app",
    });
    const info = finalizeAppData(details, new Date("2026-01-01T00:00:00Z"));

    expect(info.score).toBe(0);
    expect(info.ratings).toBe(0);
    expect(info.reviews).toBe(0);
    expect(info.installs).toBe(0);
    expect(info.minInstalls).toBe(0);
    expect(info.histogram).toEqual([0, 0, 0, 0, 0]);
    expect(info.appAgeDays).toBe(0);
    expect(info.dailyInstalls).toBe(0);
    expect(info.monthlyInstalls).toBe(0);
    expect(info.publisherCountry).toBe("Unknown");
    expect(info.categories).toEqual([]);
    expect(info.permissions).toEqual({});
    expect(info.dataSafety).toEqual([]);
  });
});
