/**
 * `search()` method tests: orchestration, pagination loop and error
 * mapping — all offline via scripted HTTP clients.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { search } from "../src/methods/search";
import { InvalidInputError, DataParsingError } from "../src/errors";
import type { HttpClient, HttpResponse } from "../src/http/types";
import type { SearchApp } from "../src/types/search";

/** HTTP client routing requests by URL substring to canned bodies. */
class RoutingClient implements HttpClient {
  readonly name = "routing";
  readonly seen: Array<{ method: string; url: string; body?: string }> = [];

  constructor(
    private readonly routes: Record<string, () => { status: number; body: string }>,
  ) {}

  async get(url: string): Promise<HttpResponse> {
    return this.handle("GET", url, undefined);
  }

  async post(url: string, body: string): Promise<HttpResponse> {
    return this.handle("POST", url, body);
  }

  private handle(method: string, url: string, body: string | undefined): HttpResponse {
    this.seen.push({ method, url, body });
    for (const [needle, respond] of Object.entries(this.routes)) {
      if (url.includes(needle)) {
        const { status, body } = respond();
        return { status, body, headers: {}, url };
      }
    }
    return { status: 404, body: "not routed", headers: {}, url };
  }
}

/** A paginated qnKhOb response body with one card. */
function continuationResponse(appId: string): string {
  const appNode: unknown[] = [];
  appNode[0] = [appId, 7];
  appNode[3] = "Continuation App";
  appNode[4] = ["4.0", 4];
  const page: unknown[] = [];
  page[0] = [[appNode]]; // results list wrapping the app node
  page[7] = [null, "SECOND-TOKEN"]; // next token
  const payload = JSON.stringify([[page]]);
  return `)]}'\n\n${JSON.stringify([["wrb.fr", "qnKhOb", payload, null, []]])}`;
}

describe("search()", () => {
  test("returns first-page results from the fixture", async () => {
    const html = await loadFixture("search.html.gz");
    const client = new RoutingClient({ "/store/search": () => ({ status: 200, body: html }) });

    const apps = await search("fitness tracker", { httpClient: client, count: 10 });

    expect(apps.length).toBe(10);
    expect(apps[0]!.appId).toBe("com.google.android.apps.fitness");
    expect(apps[0]!.title).toBe("Google Fit: Activity Tracking");
    // count < available: no pagination request fired.
    expect(client.seen.length).toBe(1);
    expect(client.seen[0]!.url).toContain("q=fitness%20tracker");
    expect(client.seen[0]!.url).toContain("c=apps");
    expect(client.seen[0]!.url).toContain("hl=en");
    expect(client.seen[0]!.url).toContain("gl=US");
  });

  test("defaults to the searchCount default and stops gracefully on a null continuation", async () => {
    const html = await loadFixture("search.html.gz");
    const client = new RoutingClient({
      "/store/search": () => ({ status: 200, body: html }),
      batchexecute: () => ({ status: 200, body: `)]}'\n\n${JSON.stringify([["wrb.fr", "qnKhOb", null, null, []]])}` }),
    });

    const apps: SearchApp[] = await search("fitness tracker", { httpClient: client });

    // 24 first-page results + one null continuation attempt, then stop.
    expect(apps.length).toBe(24);
    expect(client.seen.length).toBe(2);
    expect(client.seen[1]!.url).toContain("rpcids=qnKhOb");
    expect(client.seen[1]!.url).toContain("source-path=%2Fstore%2Fsearch");
  });

  test("appends continuation results until count is reached", async () => {
    const html = await loadFixture("search.html.gz");
    const client = new RoutingClient({
      "/store/search": () => ({ status: 200, body: html }),
      batchexecute: () => ({ status: 200, body: continuationResponse("com.example.continuation") }),
    });

    // Fixture page has 24; ask for 26 → two continuations of 1 card each.
    const apps = await search("fitness tracker", { httpClient: client, count: 26 });

    expect(apps.length).toBe(26);
    expect(apps.at(-1)!.appId).toBe("com.example.continuation");
    expect(client.seen.filter((r) => r.method === "POST").length).toBe(2);
  });

  test("stops the loop when the continuation payload is malformed", async () => {
    const html = await loadFixture("search.html.gz");
    const client = new RoutingClient({
      "/store/search": () => ({ status: 200, body: html }),
      batchexecute: () => ({ status: 200, body: "garbage-not-batchexecute" }),
    });

    const apps = await search("fitness tracker", { httpClient: client, count: 200 });
    expect(apps.length).toBe(24);
  });

  test("maps the price filter onto the request URL", async () => {
    const html = await loadFixture("search.html.gz");
    const client = new RoutingClient({ "price=2": () => ({ status: 200, body: html }) });

    await search("fitness tracker", { httpClient: client, count: 10, price: "paid" });
    expect(client.seen[0]!.url).toContain("price=2");
  });

  test("normalizes locale params onto the request URL", async () => {
    const html = await loadFixture("search.html.gz");
    const client = new RoutingClient({ "hl=de&gl=DE": () => ({ status: 200, body: html }) });

    await search("fitness tracker", { httpClient: client, count: 10, lang: "de", country: "de" });
    expect(client.seen[0]!.url).toContain("hl=de");
    expect(client.seen[0]!.url).toContain("gl=DE");
  });

  test("rejects invalid queries and counts before any request", async () => {
    const client = new RoutingClient({});
    await expect(search("", { httpClient: client })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(search(undefined as unknown as string, { httpClient: client })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(search("x", { httpClient: client, count: 0 })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(search("x", { httpClient: client, count: 1.5 })).rejects.toBeInstanceOf(InvalidInputError);
    expect(client.seen.length).toBe(0);
  });

  test("rejects malformed locale options", async () => {
    await expect(search("x", { lang: "english" })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(search("x", { country: "usa" })).rejects.toBeInstanceOf(InvalidInputError);
  });

  test("throws DataParsingError when the page has no ds:4 dataset", async () => {
    const client = new RoutingClient({ "/store/search": () => ({ status: 200, body: "<html>empty</html>" }) });
    await expect(search("anything", { httpClient: client, count: 10 })).rejects.toBeInstanceOf(DataParsingError);
  });
});
