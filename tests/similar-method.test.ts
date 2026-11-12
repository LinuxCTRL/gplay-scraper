/**
 * `similar()` method tests: two-step fetch (app page → cluster page), count
 * slicing, URL construction, facade wiring and error mapping — all offline
 * via a scripted HTTP client and the frozen fixtures.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { similar } from "../src/methods/similar";
import { GPlayScraper } from "../src/index";
import { extractClusterPath } from "../src/core/parser/cluster-parser";
import {
  AppNotFoundError,
  ClusterNotFoundError,
  DataParsingError,
  InvalidInputError,
} from "../src/errors";
import type { HttpClient, HttpResponse } from "../src/http/types";

const APP_ID = "com.whatsapp";
const APP_ROUTE = "/store/apps/details?id=com.whatsapp";
const CLUSTER_ROUTE = "/store/apps/collection/cluster";

/** HTTP client routing GET requests by URL substring to canned bodies. */
class RoutingClient implements HttpClient {
  readonly name = "routing";
  readonly seen: Array<{ method: string; url: string }> = [];

  constructor(
    readonly routes: Record<string, () => { status: number; body: string }>,
  ) {}

  async get(url: string): Promise<HttpResponse> {
    this.seen.push({ method: "GET", url });
    for (const [needle, respond] of Object.entries(this.routes)) {
      if (url.includes(needle)) {
        const { status, body } = respond();
        return { status, body, headers: {}, url };
      }
    }
    return { status: 404, body: "not routed", headers: {}, url };
  }

  async post(url: string, body: string): Promise<HttpResponse> {
    void body;
    this.seen.push({ method: "POST", url });
    return { status: 405, body: "POST not expected", headers: {}, url };
  }
}

/** Routing client wired with the frozen app page and its cluster page. */
async function fixtureClient(): Promise<{ client: RoutingClient; clusterPath: string }> {
  const appHtml = await loadFixture("app.html.gz");
  const clusterHtml = await loadFixture("similar.html.gz");
  const clusterPath = extractClusterPath(appHtml);
  if (clusterPath === undefined) throw new Error("app fixture has no cluster link");

  const client = new RoutingClient({
    [APP_ROUTE]: () => ({ status: 200, body: appHtml }),
    [CLUSTER_ROUTE]: () => ({ status: 200, body: clusterHtml }),
  });
  return { client, clusterPath };
}

describe("similar()", () => {
  test("fetches the app page, follows its cluster link and parses the cards", async () => {
    const { client, clusterPath } = await fixtureClient();

    const apps = await similar(APP_ID, { httpClient: client });

    expect(apps).toHaveLength(50);
    expect(apps[0]!.appId).toBe("com.google.android.apps.messaging");
    expect(apps[0]!.title).toBe("Google Messages");
    expect(apps.at(-1)!.title).toBe("LINE: Calls & Messages");

    expect(client.seen).toHaveLength(2);
    expect(client.seen[0]!.url).toBe(
      "https://play.google.com/store/apps/details?id=com.whatsapp&hl=en&gl=US",
    );
    // The cluster `gsr` token is passed through verbatim, with locale appended.
    expect(client.seen[1]!.url).toBe(`https://play.google.com${clusterPath}&hl=en&gl=US`);
  });

  test("slices to count; count above the served batch returns everything", async () => {
    const { client } = await fixtureClient();

    expect(await similar(APP_ID, { httpClient: client, count: 5 })).toHaveLength(5);
    expect(await similar(APP_ID, { httpClient: client, count: 500 })).toHaveLength(50);
    // Default count is 100 — the cluster's single batch (50) is returned whole.
    expect(await similar(APP_ID, { httpClient: client })).toHaveLength(50);
  });

  test("passes locale codes to both requests with the standard casing", async () => {
    const { client } = await fixtureClient();

    await similar(APP_ID, { httpClient: client, lang: "pt-br", country: "br" });

    expect(client.seen[0]!.url).toContain("hl=pt-BR");
    expect(client.seen[0]!.url).toContain("gl=BR");
    expect(client.seen[1]!.url).toEndWith("&hl=pt-BR&gl=BR");
  });

  test("returns [] without a second request when the app has no cluster link", async () => {
    const client = new RoutingClient({
      [APP_ROUTE]: () => ({ status: 200, body: "<html><body>no similar apps</body></html>" }),
    });

    expect(await similar(APP_ID, { httpClient: client })).toEqual([]);
    expect(client.seen).toHaveLength(1);
  });

  test("maps app-page HTTP 404 to AppNotFoundError", async () => {
    const client = new RoutingClient({
      [APP_ROUTE]: () => ({ status: 404, body: "not found" }),
    });

    const error = await similar("com.example.missing", { httpClient: client }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppNotFoundError);
    expect((error as Error).message).toBe("App not found: com.example.missing");
    expect(client.seen).toHaveLength(1);
  });

  test("maps cluster-page HTTP 404 to ClusterNotFoundError", async () => {
    const { client, clusterPath } = await fixtureClient();
    client.routes[CLUSTER_ROUTE] = () => ({ status: 404, body: "gone" });

    const error = await similar(APP_ID, { httpClient: client }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ClusterNotFoundError);
    expect((error as Error).message).toBe(`Cluster not found: ${clusterPath}`);
    expect(client.seen).toHaveLength(2);
  });

  test("throws DataParsingError when the cluster page has no ds:3 payload", async () => {
    const { client } = await fixtureClient();
    client.routes[CLUSTER_ROUTE] = () => ({ status: 200, body: "<html><body>consent wall</body></html>" });

    await expect(similar(APP_ID, { httpClient: client })).rejects.toBeInstanceOf(DataParsingError);
  });

  test("rejects invalid inputs before any request", async () => {
    const client = new RoutingClient({});

    await expect(similar("", { httpClient: client })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(similar("   ", { httpClient: client })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(similar(undefined as unknown as string, { httpClient: client })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(similar(APP_ID, { httpClient: client, count: 0 })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(similar(APP_ID, { httpClient: client, count: -3 })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(similar(APP_ID, { httpClient: client, count: 1.5 })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(similar(APP_ID, { httpClient: client, lang: "english" })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(similar(APP_ID, { httpClient: client, country: "usa" })).rejects.toBeInstanceOf(
      InvalidInputError,
    );

    expect(client.seen).toHaveLength(0);
  });
});

describe("GPlayScraper facade — similar()", () => {
  test("passes a fixed HTTP client through to the method", async () => {
    const { client } = await fixtureClient();
    const scraper = new GPlayScraper({ httpClient: client, rateLimitDelayMs: 0 });

    const apps = await scraper.similar(APP_ID, { count: 3 });

    expect(apps).toHaveLength(3);
    expect(client.seen[0]!.url).toContain(APP_ROUTE);
    expect(client.seen[1]!.url).toContain(CLUSTER_ROUTE);
  });
});
