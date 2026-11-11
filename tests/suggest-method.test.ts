/**
 * `suggest()` / `suggestNested()` method tests: request construction, count
 * slicing and error mapping — all offline via scripted HTTP clients.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { suggest, suggestNested } from "../src/methods/suggest";
import { DataParsingError, InvalidInputError, SuggestNotFoundError } from "../src/errors";
import type { HttpClient, HttpRequestOptions, HttpResponse } from "../src/http/types";

/** Builds an IJ4APc batchexecute response body serving `terms`. */
function suggestResponse(terms: (string | null)[]): string {
  const inner = [[terms.map((t) => (t === null ? null : [t, null, null])), "TOKEN"]];
  return `)]}'\n\n${JSON.stringify([["wrb.fr", "IJ4APc", JSON.stringify(inner), null, []]])}`;
}

/** Extracts the searched term from an `f.req=` body. */
function decodeTerm(body: string): string {
  const envelope = JSON.parse(decodeURIComponent(body.slice("f.req=".length))) as unknown[][][];
  const payload = JSON.parse(envelope[0]![0]![1] as string) as unknown[][];
  return (payload[0]![1] as unknown[])[0] as string;
}

/** Extracts the full payload array from an `f.req=` body. */
function decodePayload(body: string): unknown[][] {
  const envelope = JSON.parse(decodeURIComponent(body.slice("f.req=".length))) as unknown[][][];
  return JSON.parse(envelope[0]![0]![1] as string) as unknown[][];
}

/** Routes suggest POSTs by the term found in the request body. */
class TermRoutingClient implements HttpClient {
  readonly name = "term-routing";
  readonly seen: Array<{ url: string; term: string; body: string; headers?: Record<string, string> }> = [];

  constructor(
    private readonly routes: Record<string, (call: number) => { status: number; body: string }>,
    private readonly fallback: (call: number) => { status: number; body: string } = () => ({
      status: 200,
      body: suggestResponse([]),
    }),
  ) {}

  private calls = 0;

  async get(url: string, options?: HttpRequestOptions): Promise<HttpResponse> {
    void options;
    return { status: 404, body: "GET not routed", headers: {}, url };
  }

  async post(url: string, body: string, options?: HttpRequestOptions): Promise<HttpResponse> {
    this.calls += 1;
    const term = decodeTerm(body);
    this.seen.push({ url, term, body, headers: options?.headers });
    const respond = this.routes[term] ?? this.fallback;
    const { status, body: responseBody } = respond(this.calls);
    return { status, body: responseBody, headers: {}, url };
  }
}

describe("suggest()", () => {
  test("returns the fixture suggestions sliced to count", async () => {
    const fixture = await loadFixture("suggest.txt.gz");
    const client = new TermRoutingClient({ fitness: () => ({ status: 200, body: fixture }) });

    const result = await suggest("fitness", { httpClient: client, count: 2 });

    expect(result.length).toBe(2);
    expect(result[0]).toBe("fitness apps");
    expect(result).toContain("fitness");
    expect(client.seen.length).toBe(1);
  });

  test("defaults count to 5", async () => {
    const fixture = await loadFixture("suggest.txt.gz");
    const client = new TermRoutingClient({ fitness: () => ({ status: 200, body: fixture }) });

    const result = await suggest("fitness", { httpClient: client });

    expect(result.length).toBeLessThanOrEqual(5);
    expect(result.length).toBeGreaterThan(2);
  });

  test("builds the upstream request URL, headers and payload", async () => {
    const client = new TermRoutingClient({ whatsapp: () => ({ status: 200, body: suggestResponse(["whatsapp business"]) }) });

    await suggest("whatsapp", { httpClient: client, lang: "fr", country: "FR" });

    const request = client.seen[0]!;
    expect(request.url).toBe("https://play.google.com/_/PlayStoreUi/data/batchexecute?rpcids=IJ4APc&hl=fr&gl=FR");
    expect(request.headers!["Content-Type"]).toBe("application/x-www-form-urlencoded");
    // Payload layout (upstream verbatim): [[null, [term], [10], [2], 4]].
    expect(decodePayload(request.body)).toEqual([[null, ["whatsapp"], [10], [2], 4]]);
    expect(request.term).toBe("whatsapp");
  });

  test("URL-encodes terms with special characters", async () => {
    const client = new TermRoutingClient({ "café müsik": () => ({ status: 200, body: suggestResponse(["café latte"]) }) });

    const result = await suggest("café müsik", { httpClient: client });

    expect(client.seen[0]!.term).toBe("café müsik");
    expect(result).toEqual(["café latte"]);
  });

  test("returns [] for a null terms slot (gibberish)", async () => {
    const inner = [[null, "CAhKAggD"]];
    const body = `)]}'\n\n${JSON.stringify([["wrb.fr", "IJ4APc", JSON.stringify(inner), null, []]])}`;
    const client = new TermRoutingClient({ zzz: () => ({ status: 200, body }) });

    const result = await suggest("zzz", { httpClient: client });
    expect(result).toEqual([]);
  });

  test("maps HTTP 404 to SuggestNotFoundError", async () => {
    const client = new TermRoutingClient({ fitness: () => ({ status: 404, body: "not found" }) });

    await expect(suggest("fitness", { httpClient: client })).rejects.toBeInstanceOf(SuggestNotFoundError);
    expect(client.seen.length).toBe(1);
  });

  test("propagates DataParsingError for unparseable bodies", async () => {
    const client = new TermRoutingClient({ fitness: () => ({ status: 200, body: "totally-not-batchexecute" }) });

    await expect(suggest("fitness", { httpClient: client })).rejects.toBeInstanceOf(DataParsingError);
  });

  test("rejects invalid inputs before any request", async () => {
    const client = new TermRoutingClient({});

    await expect(suggest("", { httpClient: client })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(suggest(undefined as unknown as string, { httpClient: client })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(suggest("   ", { httpClient: client })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(suggest("x", { httpClient: client, count: 0 })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(suggest("x", { httpClient: client, count: 1.5 })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(suggest("x", { lang: "english" })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(suggest("x", { country: "usa" })).rejects.toBeInstanceOf(InvalidInputError);

    expect(client.seen.length).toBe(0);
  });
});

describe("suggestNested()", () => {
  test("fetches suggestions for each first-level suggestion", async () => {
    const client = new TermRoutingClient({
      fit: () => ({ status: 200, body: suggestResponse(["fitbit", "fitpro"]) }),
      fitbit: () => ({ status: 200, body: suggestResponse(["fitbit app", "fitbit versa"]) }),
      fitpro: () => ({ status: 200, body: suggestResponse(["fitpro watch"]) }),
    });

    const result = await suggestNested("fit", { httpClient: client, count: 2 });

    expect(result).toEqual({
      fitbit: ["fitbit app", "fitbit versa"],
      fitpro: ["fitpro watch"],
    });
    // One first-level request plus one per suggestion, issued sequentially.
    expect(client.seen.map((s) => s.term)).toEqual(["fit", "fitbit", "fitpro"]);
  });

  test("respects count at both levels", async () => {
    const client = new TermRoutingClient({
      a: () => ({ status: 200, body: suggestResponse(["a1", "a2", "a3"]) }),
      a1: () => ({ status: 200, body: suggestResponse(["a1x", "a1y", "a1z"]) }),
      a2: () => ({ status: 200, body: suggestResponse(["a2x", "a2y", "a2z"]) }),
      a3: () => ({ status: 200, body: suggestResponse(["a3x"]) }),
    });

    const result = await suggestNested("a", { httpClient: client, count: 2 });

    // First level sliced to 2; second level sliced to 2 per term.
    expect(Object.keys(result)).toEqual(["a1", "a2"]);
    expect(result["a1"]).toEqual(["a1x", "a1y"]);
    expect(result["a2"]).toEqual(["a2x", "a2y"]);
    expect(client.seen.map((s) => s.term)).toEqual(["a", "a1", "a2"]);
  });

  test("returns {} when the first level has no suggestions", async () => {
    const client = new TermRoutingClient({ fit: () => ({ status: 200, body: suggestResponse([]) }) });

    const result = await suggestNested("fit", { httpClient: client });
    expect(result).toEqual({});
    expect(client.seen.length).toBe(1);
  });

  test("propagates first-level errors", async () => {
    const client = new TermRoutingClient({ fit: () => ({ status: 404, body: "nope" }) });

    await expect(suggestNested("fit", { httpClient: client })).rejects.toBeInstanceOf(SuggestNotFoundError);
    expect(client.seen.length).toBe(1);
  });

  test("rejects invalid terms before any request", async () => {
    const client = new TermRoutingClient({});
    await expect(suggestNested("", { httpClient: client })).rejects.toBeInstanceOf(InvalidInputError);
    expect(client.seen.length).toBe(0);
  });
});
