/**
 * `list()` method tests: `vyAe2` request shape (URL + payload slots), count
 * slicing, category normalization, facade wiring and error mapping — all
 * offline via a scripted HTTP client and the frozen chart fixtures.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { list } from "../src/methods/list";
import { GPlayScraper } from "../src/index";
import { HttpClientChain } from "../src/http/chain";
import { nestedLookup } from "../src/utils/nested";
import {
  DataParsingError,
  InvalidInputError,
  ListNotFoundError,
} from "../src/errors";
import type { HttpClient, HttpRequestOptions, HttpResponse } from "../src/http/types";

/** Loads a fixture body (gzip-compressed). */
function fixtureBody(name: string): string {
  return gunzipSync(Buffer.from(readFileSync(`${import.meta.dir}/fixtures/${name}`))).toString("utf-8");
}

const FREE_BODY = fixtureBody("list-free.txt.gz");
const PAID_BODY = fixtureBody("list-paid.txt.gz");

/** HTTP client answering POSTs from a canned responder and recording requests. */
class ListClient implements HttpClient {
  readonly name = "list-test";
  readonly seen: Array<{ method: string; url: string; body: string }> = [];

  constructor(private responder: () => { status: number; body: string }) {}

  setResponse(responder: () => { status: number; body: string }): void {
    this.responder = responder;
  }

  async get(url: string, _options?: HttpRequestOptions): Promise<HttpResponse> {
    this.seen.push({ method: "GET", url, body: "" });
    return { status: 405, body: "GET not expected", headers: {}, url };
  }

  async post(url: string, body: string, _options?: HttpRequestOptions): Promise<HttpResponse> {
    this.seen.push({ method: "POST", url, body });
    const { status, body: responseBody } = this.responder();
    return { status, body: responseBody, headers: {}, url };
  }
}

/** Wraps a client in a zero-delay chain so tests do not pay the rate limit. */
function chainFor(client: HttpClient): HttpClientChain {
  return new HttpClientChain({ clients: [client], rateLimitDelayMs: 0, retries: 0 });
}

/** Free-chart client (TOP_FREE/APPLICATION, 5 apps). */
function freeClient(): ListClient {
  return new ListClient(() => ({ status: 200, body: FREE_BODY }));
}

/** Decodes the `f.req` envelope of a request body into the RPC payload. */
function decodePayload(body: string): unknown {
  expect(body.startsWith("f.req=")).toBe(true);
  const envelope = JSON.parse(decodeURIComponent(body.slice("f.req=".length)));
  return JSON.parse(nestedLookup(envelope, [0, 0, 1]) as string);
}

describe("list()", () => {
  test("parses the default TOP_FREE/APPLICATION chart", async () => {
    const client = freeClient();

    const apps = await list("TOP_FREE", { httpClient: chainFor(client) });

    expect(apps).toHaveLength(5);
    expect(apps[0]!.appId).toBe("com.facebook.aura");
    expect(apps[0]!.title).toBe("Muse from Meta");
    expect(client.seen).toHaveLength(1);
  });

  test("sends the expected URL and payload slots", async () => {
    const client = freeClient();

    await list("TOP_FREE", { httpClient: chainFor(client), count: 5 });

    const request = client.seen[0]!;
    expect(request.method).toBe("POST");
    expect(request.url).toBe(
      "https://play.google.com/_/PlayStoreUi/data/batchexecute" +
        "?rpcids=vyAe2&source-path=%2Fstore%2Fapps&hl=en&gl=US",
    );

    const payload = decodePayload(request.body);
    // Page size: payload[0][1][0][1] = [20, count].
    expect(nestedLookup(payload, [0, 1, 0, 1])).toEqual([20, 5]);
    // Chart selector: payload[0][2] = [2, cluster, category].
    expect(nestedLookup(payload, [0, 2])).toEqual([2, "topselling_free", "APPLICATION"]);
  });

  test("maps each collection to its cluster name", async () => {
    const cases = [
      ["TOP_FREE", "topselling_free"],
      ["TOP_PAID", "topselling_paid"],
      ["TOP_GROSSING", "topgrossing"],
    ] as const;

    for (const [collection, cluster] of cases) {
      const client = freeClient();
      await list(collection, { httpClient: chainFor(client) });

      const payload = decodePayload(client.seen[0]!.body);
      expect(nestedLookup(payload, [0, 2])).toEqual([2, cluster, "APPLICATION"]);
    }
  });

  test("normalizes the category (trim + uppercase)", async () => {
    const client = freeClient();

    await list("TOP_PAID", { httpClient: chainFor(client), category: "  game  " });

    const payload = decodePayload(client.seen[0]!.body);
    expect(nestedLookup(payload, [0, 2])).toEqual([2, "topselling_paid", "GAME"]);
  });

  test("slices to count", async () => {
    const client = freeClient();

    expect(await list("TOP_FREE", { httpClient: chainFor(client), count: 2 })).toHaveLength(2);
    expect(await list("TOP_FREE", { httpClient: chainFor(client), count: 99 })).toHaveLength(5);
    expect(await list("TOP_FREE", { httpClient: chainFor(client) })).toHaveLength(5);
  });

  test("parses a paid chart, including micros prices", async () => {
    const client = new ListClient(() => ({ status: 200, body: PAID_BODY }));

    const apps = await list("TOP_PAID", { httpClient: chainFor(client), category: "GAME", count: 3 });

    expect(apps).toHaveLength(3);
    expect(apps[0]!.title).toBe("Minecraft: Dream it, Build it!");
    expect(apps[0]!.price).toBe(6.99);
    expect(apps[0]!.free).toBe(false);
    expect(apps[0]!.genre).toBe("Arcade");
  });

  test("passes locale codes to the request with the standard casing", async () => {
    const client = freeClient();

    await list("TOP_GROSSING", { httpClient: chainFor(client), lang: "pt-br", country: "br" });

    expect(client.seen[0]!.url).toContain("hl=pt-BR");
    expect(client.seen[0]!.url).toContain("gl=BR");
  });

  test("maps HTTP 404 to ListNotFoundError", async () => {
    const client = new ListClient(() => ({ status: 404, body: "not found" }));

    const error = await list("TOP_FREE", { httpClient: chainFor(client) }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ListNotFoundError);
    expect((error as Error).message).toBe("List not found: TOP_FREE/APPLICATION");
  });

  test("maps a null RPC payload to ListNotFoundError", async () => {
    const client = new ListClient(() => ({
      status: 200,
      body: `)]}'\n\n${JSON.stringify([["wrb.fr", "vyAe2", null]])}`,
    }));

    await expect(list("TOP_FREE", { httpClient: chainFor(client) })).rejects.toBeInstanceOf(
      ListNotFoundError,
    );
  });

  test("throws DataParsingError for a non-batchexecute response", async () => {
    const client = new ListClient(() => ({ status: 200, body: "<html>consent wall</html>" }));

    await expect(list("TOP_FREE", { httpClient: chainFor(client) })).rejects.toBeInstanceOf(
      DataParsingError,
    );
  });

  test("rejects invalid inputs before any request", async () => {
    const client = freeClient();
    const httpClient = chainFor(client);

    await expect(list("TOP_NEW" as never, { httpClient })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(list("TOP_FREE", { httpClient, category: "" })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(list("TOP_FREE", { httpClient, category: "   " })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(list("TOP_FREE", { httpClient, category: "TOP GAME" })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(list("TOP_FREE", { httpClient, category: "GAME-ACTION" })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(list("TOP_FREE", { httpClient, count: 0 })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(list("TOP_FREE", { httpClient, count: -3 })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(list("TOP_FREE", { httpClient, count: 1.5 })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(list("TOP_FREE", { httpClient, lang: "english" })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(list("TOP_FREE", { httpClient, country: "usa" })).rejects.toBeInstanceOf(
      InvalidInputError,
    );

    expect(client.seen).toHaveLength(0);
  });
});

describe("GPlayScraper facade — list()", () => {
  test("passes a fixed HTTP client through to the method", async () => {
    const client = freeClient();
    const scraper = new GPlayScraper({ httpClient: client, rateLimitDelayMs: 0 });

    const apps = await scraper.list("TOP_FREE", { count: 3 });

    expect(apps).toHaveLength(3);
    expect(client.seen[0]!.url).toContain("rpcids=vyAe2");
    expect(client.seen[0]!.body.startsWith("f.req=")).toBe(true);
  });
});
