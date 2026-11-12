/**
 * `developer()` method tests: URL selection and encoding, count slicing,
 * facade wiring and error mapping — all offline via a scripted HTTP client.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { developer } from "../src/methods/developer";
import { GPlayScraper } from "../src/index";
import { DataParsingError, DeveloperNotFoundError, InvalidInputError } from "../src/errors";
import type { HttpClient, HttpResponse } from "../src/http/types";

const NUMERIC_ID = "5700313618786177705";

/** HTTP client routing GET requests by URL substring to canned bodies. */
class RoutingClient implements HttpClient {
  readonly name = "routing";
  readonly seen: Array<{ method: string; url: string }> = [];

  constructor(
    private readonly routes: Record<string, () => { status: number; body: string }>,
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

const NUMERIC_ROUTE = "/store/apps/dev?id=";
const STRING_ROUTE = "/store/apps/developer?id=";

describe("developer()", () => {
  test("fetches the numeric dev page and parses the portfolio", async () => {
    const html = await loadFixture("developer-numeric.html.gz");
    const client = new RoutingClient({ [NUMERIC_ROUTE]: () => ({ status: 200, body: html }) });

    const apps = await developer(NUMERIC_ID, { httpClient: client });

    expect(apps).toHaveLength(10);
    expect(apps[0]!.appId).toBe("com.google.android.apps.youtube.unplugged");
    expect(apps[0]!.title).toBe("YouTube TV: Live TV & more");
    expect(apps.at(-1)!.title).toBe("Files by Google");
    expect(client.seen).toHaveLength(1);
    expect(client.seen[0]!.method).toBe("GET");
    expect(client.seen[0]!.url).toBe(`https://play.google.com/store/apps/dev?id=${NUMERIC_ID}&hl=en&gl=US`);
  });

  test("fetches the string dev page and unwraps its cards", async () => {
    const html = await loadFixture("developer-string.html.gz");
    const client = new RoutingClient({ [STRING_ROUTE]: () => ({ status: 200, body: html }) });

    const apps = await developer("Google LLC", { httpClient: client });

    expect(apps).toHaveLength(20);
    expect(apps[0]!.appId).toBe("com.android.chrome");
    expect(client.seen[0]!.url).toBe(
      "https://play.google.com/store/apps/developer?id=Google%20LLC&hl=en&gl=US",
    );
  });

  test("keeps a raw `+` in the id (form-decoded to a space by the store)", async () => {
    const html = await loadFixture("developer-string.html.gz");
    const client = new RoutingClient({ [STRING_ROUTE]: () => ({ status: 200, body: html }) });

    await developer("Google+LLC", { httpClient: client });

    // `%2B` is answered with HTTP 404 by the store; the raw `+` resolves.
    expect(client.seen[0]!.url).toBe("https://play.google.com/store/apps/developer?id=Google+LLC&hl=en&gl=US");
    expect(client.seen[0]!.url).not.toContain("%2B");
  });

  test("passes locale codes through with the standard casing", async () => {
    const html = await loadFixture("developer-string.html.gz");
    const client = new RoutingClient({ [STRING_ROUTE]: () => ({ status: 200, body: html }) });

    await developer("Google LLC", { httpClient: client, lang: "pt-br", country: "br" });

    expect(client.seen[0]!.url).toContain("hl=pt-BR");
    expect(client.seen[0]!.url).toContain("gl=BR");
  });

  test("slices to count; count above the served batch returns everything", async () => {
    const html = await loadFixture("developer-string.html.gz");
    const client = new RoutingClient({ [STRING_ROUTE]: () => ({ status: 200, body: html }) });

    expect(await developer("Google LLC", { httpClient: client, count: 3 })).toHaveLength(3);
    expect(await developer("Google LLC", { httpClient: client, count: 500 })).toHaveLength(20);
    // Default count is 100 — the page's first batch (20) is returned whole.
    expect(await developer("Google LLC", { httpClient: client })).toHaveLength(20);
  });

  test("maps HTTP 404 to DeveloperNotFoundError", async () => {
    const client = new RoutingClient({
      [NUMERIC_ROUTE]: () => ({ status: 404, body: "not found" }),
    });

    const error = await developer("9999999999999999999", { httpClient: client }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(DeveloperNotFoundError);
    expect((error as Error).message).toBe("Developer not found: 9999999999999999999");
    expect(client.seen).toHaveLength(1);
  });

  test("throws DataParsingError when the page has no ds:3 payload", async () => {
    const client = new RoutingClient({
      [NUMERIC_ROUTE]: () => ({ status: 200, body: "<html><body>consent wall</body></html>" }),
    });

    await expect(developer(NUMERIC_ID, { httpClient: client })).rejects.toBeInstanceOf(DataParsingError);
  });

  test("rejects invalid inputs before any request", async () => {
    const client = new RoutingClient({});

    await expect(developer("", { httpClient: client })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(developer("   ", { httpClient: client })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(developer(undefined as unknown as string, { httpClient: client })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(developer("x", { httpClient: client, count: 0 })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(developer("x", { httpClient: client, count: -3 })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(developer("x", { httpClient: client, count: 1.5 })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(developer("x", { httpClient: client, lang: "english" })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(developer("x", { httpClient: client, country: "usa" })).rejects.toBeInstanceOf(
      InvalidInputError,
    );

    expect(client.seen).toHaveLength(0);
  });
});

describe("GPlayScraper facade — developer()", () => {
  test("passes a fixed HTTP client through to the method", async () => {
    const html = await loadFixture("developer-numeric.html.gz");
    const client = new RoutingClient({ [NUMERIC_ROUTE]: () => ({ status: 200, body: html }) });
    const scraper = new GPlayScraper({ httpClient: client, rateLimitDelayMs: 0 });

    const apps = await scraper.developer(NUMERIC_ID);

    expect(apps).toHaveLength(10);
    expect(client.seen[0]!.url).toContain(`/store/apps/dev?id=${NUMERIC_ID}`);
  });
});
