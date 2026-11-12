/**
 * Top-chart list parser tests against the frozen `vyAe2` fixtures — a free
 * chart (TOP_FREE/APPLICATION, 5 apps) and a paid chart (TOP_PAID/GAME,
 * 3 apps, all with micros prices) — plus synthetic payloads for layouts the
 * live fixtures do not carry.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { nestedLookup } from "../src/utils/nested";
import { parseBatchexecuteResponse } from "../src/core/batchexecute";
import { buildListPayload } from "../src/core/list-payload";
import { parseListPayload } from "../src/core/parser/list-parser";

/** Decodes a raw `vyAe2` response into the RPC payload the parser consumes. */
async function payloadOf(fixture: string): Promise<unknown> {
  const body = await loadFixture(fixture);
  return parseBatchexecuteResponse(body).find((entry) => entry.rpcId === "vyAe2")?.payload;
}

/** Builds a payload carrying `entries` at the chart-list path. */
function payloadWith(entries: unknown[]): unknown {
  const data: unknown[] = [];
  data[28] = [entries];
  const root: unknown[] = [];
  root[1] = [data];
  return [root];
}

/** Builds one chart entry wrapping a card tuple at index 0. */
function entryWith(card: unknown[]): unknown {
  return [card, null, 0];
}

describe("parseListPayload (free chart fixture)", () => {
  test("parses the 5 TOP_FREE/APPLICATION apps", async () => {
    const apps = parseListPayload(await payloadOf("list-free.txt.gz"));

    expect(apps).toHaveLength(5);
    expect(apps.map((app) => app.appId)).toEqual([
      "com.facebook.aura",
      "com.openai.chatgpt",
      "com.ss.android.ugc.tiktok.pro",
      "com.zhiliaoapp.musically",
      "com.eet.settings.launcher",
    ]);
    expect(apps.map((app) => app.title)).toEqual([
      "Muse from Meta",
      "ChatGPT",
      "TikTok Pro - Events",
      "TikTok - Videos, Shop & LIVE",
      "Settings Home",
    ]);
  });

  test("maps every field of the first card", async () => {
    const first = parseListPayload(await payloadOf("list-free.txt.gz"))[0]!;

    expect(first.appId).toBe("com.facebook.aura");
    expect(first.title).toBe("Muse from Meta");
    expect(first.developer).toBe("Meta Platforms, Inc.");
    expect(first.genre).toBe("Productivity");
    expect(first.installs).toBe("10,000,000+");
    expect(first.icon).toStartWith("https://play-lh.googleusercontent.com/");
    expect(first.score).toBeCloseTo(4.76, 1);
    expect(first.scoreText).toBe("4.8");
    expect(first.price).toBe(0);
    expect(first.currency).toBe("USD");
    expect(first.free).toBe(true);
    expect(first.url).toBe(
      "https://play.google.com/store/apps/details?id=com.facebook.aura",
    );
    expect(first.screenshots.length).toBeGreaterThan(20);
    expect(first.screenshots[0]).toStartWith("https://play-lh.googleusercontent.com/");
    expect(first.description!.length).toBeGreaterThan(100);
  });

  test("every card exposes the typed core fields", async () => {
    const apps = parseListPayload(await payloadOf("list-free.txt.gz"));

    for (const app of apps) {
      expect(typeof app.appId).toBe("string");
      expect(typeof app.title).toBe("string");
      expect(typeof app.url).toBe("string");
      expect(app.url).toStartWith("https://play.google.com/store/apps/details?id=");
      expect(typeof app.price).toBe("number");
      expect(typeof app.free).toBe("boolean");
      expect(Array.isArray(app.screenshots)).toBe(true);
      expect(app.screenshots.every((url) => url.startsWith("https://"))).toBe(true);
    }
  });

  test("entries wrap the card tuple at index 0 (layout pin)", async () => {
    const payload = await payloadOf("list-free.txt.gz");
    const list = nestedLookup(payload, [0, 1, 0, 28, 0]) as unknown[];

    expect(list).toHaveLength(5);
    const entry = list[0] as unknown[];
    expect(entry.length).toBe(3);
    expect(nestedLookup(entry, [0, 0, 0])).toBe("com.facebook.aura");
    expect(nestedLookup(entry, [0, 3])).toBe("Muse from Meta");
    expect(nestedLookup(entry, [0, 10, 4, 2])).toBe(
      "/store/apps/details?id=com.facebook.aura",
    );
  });
});

describe("parseListPayload (paid chart fixture)", () => {
  test("parses the 3 TOP_PAID/GAME apps", async () => {
    const apps = parseListPayload(await payloadOf("list-paid.txt.gz"));

    expect(apps.map((app) => app.appId)).toEqual([
      "com.mojang.minecraftpe",
      "com.AurochDigital.WarhammerSurvivors",
      "com.robtopx.geometryjump",
    ]);
    expect(apps.map((app) => app.title)).toEqual([
      "Minecraft: Dream it, Build it!",
      "Warhammer Survivors",
      "Geometry Dash",
    ]);
  });

  test("converts micros prices to major units and marks the apps paid", async () => {
    const [minecraft, warhammer, geometry] = parseListPayload(await payloadOf("list-paid.txt.gz"));

    expect(minecraft!.price).toBe(6.99);
    expect(minecraft!.free).toBe(false);
    expect(minecraft!.currency).toBe("USD");
    expect(minecraft!.genre).toBe("Arcade");
    expect(minecraft!.installs).toBe("100,000,000+");

    expect(warhammer!.price).toBe(7.19);
    expect(warhammer!.free).toBe(false);
    expect(geometry!.price).toBe(3.99);
    expect(geometry!.free).toBe(false);
  });
});

describe("parseListPayload (synthetic)", () => {
  test("returns [] when the chart list is absent", () => {
    expect(parseListPayload(null)).toEqual([]);
    expect(parseListPayload({})).toEqual([]);
    expect(parseListPayload([null, [null, [null]]])).toEqual([]);
  });

  test("drops entries with no title or app id", () => {
    const kept = entryWith([["com.example.kept", 7], null, null, "Kept"]);
    const untitled = entryWith([["com.example.untitled", 7], null, null, null]);
    const noId = entryWith([[null, 7], null, null, "No id"]);

    const payload = payloadWith([kept, untitled, noId, []]);

    expect(parseListPayload(payload).map((app) => app.appId)).toEqual(["com.example.kept"]);
  });

  test("defaults price to 0, free to false and screenshots to []", () => {
    const entry = entryWith([["com.example.min", 7], null, null, "Minimal"]);
    const [app] = parseListPayload(payloadWith([entry]));

    expect(app!.price).toBe(0);
    expect(app!.free).toBe(false);
    expect(app!.screenshots).toEqual([]);
    expect(app!.currency).toBeUndefined();
    expect(app!.url).toBe("https://play.google.com/store/apps/details?id=com.example.min");
  });
});

describe("buildListPayload", () => {
  test("substitutes count, cluster and category", () => {
    const payload = buildListPayload("topselling_paid", "GAME", 7);

    expect(payload).toContain("[20,7]");
    expect(payload).toContain('[2,"topselling_paid","GAME"]');
    expect(payload).not.toContain("__COUNT__");
    expect(payload).not.toContain("__COLLECTION__");
    expect(payload).not.toContain("__CATEGORY__");
    expect(() => JSON.parse(payload)).not.toThrow();
  });
});
