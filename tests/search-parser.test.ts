/**
 * Search parser tests against the frozen "fitness tracker" fixture.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { extractInitDataCallback } from "../src/utils/init-data";
import { cleanJsonString } from "../src/utils/json";
import { nestedLookup } from "../src/utils/nested";
import {
  parseExactMatchCard,
  parseSearchCard,
  parseSearchContinuation,
  parseSearchDataset,
} from "../src/core/parser/search-parser";
import type { SearchApp } from "../src/types/search";

/** Loads the fixture's raw ds:4 object literal. */
async function loadDs4Raw(): Promise<string> {
  const html = await loadFixture("search.html.gz");
  const raw = extractInitDataCallback(html, "ds:4");
  expect(raw).toBeDefined();
  return raw!;
}

describe("parseSearchDataset (fixture)", () => {
  test("parses all first-page result cards", async () => {
    const dataset = parseSearchDataset(await loadDs4Raw());

    expect(dataset.apps.length).toBe(24);
    expect(dataset.token).toEqual("EAEaIAgBEIitl50CGMqSkPEEGPD_nMMFGKj0o6wDGOLTjcAE");
  });

  test("first card fields map correctly", async () => {
    const { apps } = parseSearchDataset(await loadDs4Raw());
    const first = apps[0]!;

    expect(first.appId).toBe("com.google.android.apps.fitness");
    expect(first.title).toBe("Google Fit: Activity Tracking");
    expect(first.developer).toBe("Google LLC");
    expect(first.genre).toBe("Health & Fitness");
    expect(first.installs).toBe("100,000,000+");
    expect(first.free).toBe(true);
    expect(first.currency).toBe("USD");
    expect(first.score).toBeCloseTo(3.46, 2);
    expect(first.scoreText).toBe("3.5");
    expect(first.url).toBe("https://play.google.com/store/apps/details?id=com.google.android.apps.fitness");
    expect(first.icon).toStartWith("https://play-lh.googleusercontent.com/");
    expect(first.summary).toContain("Google Fit");
    expect(first.summary).not.toContain("<br>");
  });

  test("all fixture results are free apps with USD currency", async () => {
    const { apps } = parseSearchDataset(await loadDs4Raw());
    expect(apps.every((a) => a.free)).toBe(true);
    expect(apps.every((a) => a.currency === "USD")).toBe(true);
  });

  test("no featured card on a generic query", async () => {
    const { apps } = parseSearchDataset(await loadDs4Raw());
    // Every card comes from the regular list layout (genre present).
    expect(apps.every((a) => a.genre !== undefined)).toBe(true);
  });
});

describe("parseSearchCard", () => {
  test("returns undefined when the card has no appId", () => {
    expect(parseSearchCard(null)).toBeUndefined();
    expect(parseSearchCard(undefined)).toBeUndefined();
    expect(parseSearchCard([])).toBeUndefined();
    expect(parseSearchCard([null])).toBeUndefined();
  });

  test("builds the canonical details URL from the relative path", () => {
    const appNode: unknown[] = [];
    appNode[0] = ["com.example.app", 7]; // appId pair
    appNode[3] = "Example App"; // title
    appNode[4] = ["4.1", 4.1]; // score pair
    appNode[5] = "Tools"; // genre
    appNode[10] = [null, null, null, null, [null, null, "/store/apps/details?id=com.example.app"]]; // url at [10][4][2]

    const parsed = parseSearchCard(appNode)!;
    expect(parsed.appId).toBe("com.example.app");
    expect(parsed.title).toBe("Example App");
    expect(parsed.url).toBe("https://play.google.com/store/apps/details?id=com.example.app");
    expect(parsed.genre).toBe("Tools");
  });
});

describe("parseExactMatchCard", () => {
  /** Featured card with a full-app-details layout (indices 16/17). */
  const featuredCard = (): unknown[] => {
    const node: unknown[] = [];
    const details: unknown[] = [];
    details[0] = ["Featured App"]; // [16,2,0,0]
    details[51] = [["4.8", 4.8]]; // [16,2,51,0,0] / [16,2,51,0,1]
    details[68] = ["Featured Dev"]; // [16,2,68,0]
    details[73] = [[null, "A featured app"]]; // [16,2,73,0,1]
    details[95] = [[null, 2, null, [null, null, "https://img/icon"]]]; // [16,2,95,0,3,2]
    node[16] = [null, null, details]; // [16,2] = details

    // node[17][0][0][4][2] = details URL; node[17][0][2][0][1] = [micros, currency]
    const urlTuple: unknown[] = [];
    urlTuple[4] = [null, null, "/store/apps/details?id=com.featured.app"];
    const priceTuple = [null, [[0, "USD"]]];
    const sub: unknown[] = [];
    sub[0] = urlTuple;
    sub[2] = priceTuple;
    node[17] = [sub];
    return node;
  };

  test("extracts the appId from the details URL", () => {
    const app = parseExactMatchCard(featuredCard())!;

    expect(app.appId).toBe("com.featured.app");
    expect(app.title).toBe("Featured App");
    expect(app.developer).toBe("Featured Dev");
    expect(app.score).toBe(4.8);
    expect(app.scoreText).toBe("4.8");
    expect(app.summary).toBe("A featured app");
    expect(app.url).toBe("https://play.google.com/store/apps/details?id=com.featured.app");
    expect(app.icon).toBe("https://img/icon");
    expect(app.genre).toBeUndefined();
  });

  test("returns undefined without a details URL", () => {
    expect(parseExactMatchCard([null, null])).toBeUndefined();
    expect(parseExactMatchCard(null)).toBeUndefined();
  });
});

describe("parseSearchContinuation", () => {
  /** A paginated qnKhOb-style payload: results [0][0][0], token [0][0][7][1]. */
  function continuationPayload(appNodes: unknown[][], token?: string): unknown {
    const page: unknown[] = [];
    page[0] = appNodes.map((node) => [node]); // entries wrap the app node
    if (token !== undefined) page[7] = [null, token];
    return [[page]];
  }

  test("parses result cards and the next token", () => {
    const appNode: unknown[] = [];
    appNode[0] = ["com.example.page2", 7];
    appNode[3] = "Page Two App";
    appNode[4] = ["5", 5];

    const result = parseSearchContinuation(continuationPayload([appNode], "NEXT-TOKEN"));

    expect(result).toBeDefined();
    expect(result!.apps.length).toBe(1);
    expect(result!.apps[0]!.appId).toBe("com.example.page2");
    expect(result!.apps[0]!.title).toBe("Page Two App");
    expect(result!.token).toBe("NEXT-TOKEN");
  });

  test("returns undefined for null or empty payloads", () => {
    expect(parseSearchContinuation(null)).toBeUndefined();
    expect(parseSearchContinuation([])).toBeUndefined();
    expect(parseSearchContinuation([[[]]])).toBeUndefined();
  });

  test("tolerates a missing next token", () => {
    const appNode: unknown[] = [];
    appNode[0] = ["com.example.last", 7];
    const result = parseSearchContinuation(continuationPayload([appNode]));
    expect(result!.token).toBeUndefined();
  });
});

describe("raw ds:4 layout (fixture, defensive)", () => {
  test("sections and result list match the documented paths", async () => {
    const raw = await loadDs4Raw();
    const data = JSON.parse(cleanJsonString(raw)) as { data: unknown };

    const sections = nestedLookup(data.data, [0, 1]) as unknown[];
    expect(Array.isArray(sections)).toBe(true);
    const list = nestedLookup(sections[0], [22, 0]) as unknown[];
    expect(Array.isArray(list)).toBe(true);
    expect(list.length).toBe(24);
  });
});
