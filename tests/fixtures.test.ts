/**
 * Offline validation of the live Play Store fixtures.
 *
 * These tests protect the Phase 1 foundation (init-data extraction, JSON
 * repair, nested lookup, RPC payload parsing) against regressions, and pin
 * down the payload layouts the Phase 2 parsers will consume:
 *
 * - app.html.gz    — /store/apps/details, ds:5 dataset (element-spec paths)
 * - search.html.gz — /store/search, ds:4 dataset (result list layout)
 * - reviews.txt.gz — batchexecute oCPfdb response (reviews + pagination token)
 * - suggest.txt.gz — batchexecute IJ4APc response (suggestion terms)
 *
 * Fixtures are frozen snapshots: exact-value assertions are intentional.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { extractInitDataCallback } from "../src/utils/init-data";
import { cleanJsonString } from "../src/utils/json";
import { nestedLookup } from "../src/utils/nested";
import { unescapeText } from "../src/utils/text";

/** Extracts, repairs and parses an `AF_initDataCallback` dataset. */
function parseDataset(html: string, dsKey: string): { key: string; data: unknown } {
  const raw = extractInitDataCallback(html, dsKey);
  if (raw === undefined) throw new Error(`no ${dsKey} dataset in page`);
  return JSON.parse(cleanJsonString(raw)) as { key: string; data: unknown };
}

/** Parses a batchexecute response: strips the XSSI prefix and nested JSON. */
function parseBatchexecute(body: string): { rpcId: string; inner: unknown[] } {
  expect(body.startsWith(")]}'")).toBe(true);
  const outer = JSON.parse(body.slice(4).trim()) as unknown[][];
  const entry = outer[0]!;
  const rpcId = entry[1] as string;
  const inner = JSON.parse(entry[2] as string) as unknown[];
  return { rpcId, inner };
}

describe("app fixture (ds:5 element specs)", () => {
  test("ds:5 extracts, repairs and parses with the upstream field paths", async () => {
    const html = await loadFixture("app.html.gz");
    const { key, data } = parseDataset(html, "ds:5");

    expect(key).toBe("ds:5");
    // Field paths ported from upstream models/element_specs.py.
    expect(nestedLookup(data, [1, 2, 0, 0])).toBe("WhatsApp"); // title
    expect(nestedLookup(data, [1, 2, 68, 0])).toBe("WhatsApp LLC"); // developer
    expect(nestedLookup(data, [1, 2, 51, 0, 1])).toBeCloseTo(4.6, 1); // score
  });

  test("histogram counts arrive as [display, number] pairs", async () => {
    const html = await loadFixture("app.html.gz");
    const { data } = parseDataset(html, "ds:5");

    const histogram = nestedLookup(data, [1, 2, 51, 1]) as unknown[];
    expect(Array.isArray(histogram)).toBe(true);
    // [null, 1★, 2★, 3★, 4★, 5★]
    expect(histogram.length).toBe(6);
    const fiveStars = histogram[5] as [string, number];
    expect(typeof fiveStars[0]).toBe("string");
    expect(fiveStars[1]).toBeGreaterThan(1_000_000);
  });
});

describe("search fixture (ds:4 result list)", () => {
  test("results list is reachable through the modern /store/search layout", async () => {
    const html = await loadFixture("search.html.gz");
    const { key, data } = parseDataset(html, "ds:4");

    expect(key).toBe("ds:4");
    const results = nestedLookup(data, [0, 1, 0, 22, 0]) as unknown[];
    expect(Array.isArray(results)).toBe(true);
    expect(results.length).toBeGreaterThanOrEqual(20);
  });

  test("each result exposes appId, title, developer, score and installs", async () => {
    const html = await loadFixture("search.html.gz");
    const { data } = parseDataset(html, "ds:4");
    const results = nestedLookup(data, [0, 1, 0, 22, 0]) as unknown[][];

    const first = results[0]![0] as unknown[];
    expect(first[0]).toEqual(["com.google.android.apps.fitness", 7]); // appId + type
    expect(first[3]).toBe("Google Fit: Activity Tracking"); // title
    expect(first[14]).toBe("Google LLC"); // developer
    expect(first[15]).toBe("100,000,000+"); // installs
    expect(Array.isArray(first[4])).toBe(true); // [scoreText, scoreValue]
    expect(typeof (first[4] as unknown[])[1]).toBe("number");
    expect(typeof first[5]).toBe("string"); // genre
  });

  test("result icons are bare googleusercontent URLs", async () => {
    const html = await loadFixture("search.html.gz");
    const { data } = parseDataset(html, "ds:4");
    const results = nestedLookup(data, [0, 1, 0, 22, 0]) as unknown[][];

    const icon = nestedLookup(results[0]![0], [1, 3, 2]) as string;
    expect(icon).toStartWith("https://play-lh.googleusercontent.com/");
  });
});

describe("reviews fixture (oCPfdb batchexecute)", () => {
  test("response parses into 50 reviews plus a pagination token", async () => {
    const body = await loadFixture("reviews.txt.gz");
    const { rpcId, inner } = parseBatchexecute(body);

    expect(rpcId).toBe("oCPfdb");
    expect(inner.length).toBe(3);

    const reviews = inner[0] as unknown[];
    expect(reviews.length).toBe(50);

    const token = nestedLookup(inner, [1, 1]);
    expect(typeof token).toBe("string");
    expect((token as string).length).toBeGreaterThan(20);
  });

  test("review entries follow the upstream tuple layout", async () => {
    const body = await loadFixture("reviews.txt.gz");
    const { inner } = parseBatchexecute(body);
    const review = (inner[0] as unknown[][])[0]!;

    // [id, [userName, avatarTuple], score, null, text, [seconds, nanos], thumbsUp, …]
    expect(review[0]).toMatch(/^[0-9a-f-]{36}$/); // UUID
    expect(Array.isArray(review[1])).toBe(true);
    expect(typeof review[2]).toBe("number");
    expect(typeof review[4]).toBe("string");
    const timestamp = nestedLookup(review, [5, 0]);
    expect(typeof timestamp).toBe("number");
    expect(timestamp).toBeGreaterThan(1_600_000_000); // sane Unix seconds
    expect(typeof review[6]).toBe("number"); // thumbs up count
    expect(typeof nestedLookup(review, [1, 1, 3, 2])).toBe("string"); // avatar URL
  });

  test("review text survives HTML unescaping", async () => {
    const html = await loadFixture("reviews.txt.gz");
    const { inner } = parseBatchexecute(html);
    const reviews = inner[0] as unknown[][];
    for (const review of reviews.slice(0, 10)) {
      const text = (review[0] as unknown[])[4];
      expect(unescapeText(text as string)).not.toContain("<br>");
    }
  });
});

describe("suggest fixture (IJ4APc batchexecute)", () => {
  test("response parses into suggestion terms containing the query", async () => {
    const body = await loadFixture("suggest.txt.gz");
    const { rpcId, inner } = parseBatchexecute(body);

    expect(rpcId).toBe("IJ4APc");
    const suggestions = nestedLookup(inner, [0, 0]) as unknown[][];
    expect(Array.isArray(suggestions)).toBe(true);
    expect(suggestions.length).toBeGreaterThan(3);

    const terms = suggestions.map((s) => (s as unknown[])[0] as string);
    expect(terms.some((t) => t === "fitness")).toBe(true);
    expect(terms.every((t) => typeof t === "string" && t.length > 0)).toBe(true);
  });
});
