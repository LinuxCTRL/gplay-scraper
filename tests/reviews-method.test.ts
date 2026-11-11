/**
 * `reviews()` method tests: batch orchestration, pagination loop and error
 * mapping — all offline via scripted HTTP clients.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { reviews } from "../src/methods/reviews";
import { InvalidInputError, ReviewsNotFoundError } from "../src/errors";
import type { HttpClient, HttpRequestOptions, HttpResponse } from "../src/http/types";

/** A minimal valid review tuple. */
function reviewTuple(id: string, score = 5): unknown[] {
  return [id, ["User " + id, null], score, null, `Review ${id}`, [1794330287, 0], 3, null, null, null, "2.26.43.76"];
}

/** Builds an oCPfdb batchexecute response body. */
function reviewsResponse(reviewIds: string[], token?: string): string {
  const inner = [reviewIds.map(reviewTuple), token === undefined ? null : [null, token], null];
  return `)]}'\n\n${JSON.stringify([["wrb.fr", "oCPfdb", JSON.stringify(inner), null, []]])}`;
}

/** Decodes the `f.req=` body of a recorded POST into its payload array. */
function decodeFreq(body: string): unknown[] {
  const envelope = JSON.parse(decodeURIComponent(body.slice("f.req=".length))) as unknown[][][];
  return JSON.parse(envelope[0]![0]![1] as string) as unknown[];
}

/** HTTP client routing requests by URL substring to canned bodies. */
class RoutingClient implements HttpClient {
  readonly name = "routing";
  readonly seen: Array<{ method: string; url: string; body?: string; headers?: Record<string, string> }> = [];

  constructor(
    private readonly routes: Record<string, (call: number) => { status: number; body: string }>,
  ) {}

  private calls = 0;

  async get(url: string, options?: HttpRequestOptions): Promise<HttpResponse> {
    return this.handle("GET", url, undefined, options);
  }

  async post(url: string, body: string, options?: HttpRequestOptions): Promise<HttpResponse> {
    return this.handle("POST", url, body, options);
  }

  private handle(
    method: string,
    url: string,
    body: string | undefined,
    options?: HttpRequestOptions,
  ): HttpResponse {
    this.calls += 1;
    const call = this.calls;
    this.seen.push({ method, url, body, headers: options?.headers });
    for (const [needle, respond] of Object.entries(this.routes)) {
      if (url.includes(needle)) {
        const { status, body } = respond(call);
        return { status, body, headers: {}, url };
      }
    }
    return { status: 404, body: "not routed", headers: {}, url };
  }
}

describe("reviews()", () => {
  test("fetches a single batch and slices to count", async () => {
    const fixture = await loadFixture("reviews.txt.gz");
    const client = new RoutingClient({
      batchexecute: () => ({ status: 200, body: fixture }),
    });

    const result = await reviews("com.whatsapp", { httpClient: client, count: 10 });

    expect(result.length).toBe(10);
    expect(result[0]!.reviewId).toBe("72a335fa-505c-45c1-97ce-a036a67e4dbc");
    expect(result[0]!.appVersion).toBe("2.26.43.76");
    // count < batch size: a single POST, batch capped at the remainder.
    expect(client.seen.length).toBe(1);
    const payload = decodeFreq(client.seen[0]!.body!);
    expect(payload[1]).toEqual([2, 2, [10], null, [null, null, null, null, null, null, null, null, null]]);
    expect(payload[2]).toEqual(["com.whatsapp", 7]);
  });

  test("builds the upstream request URL, headers and payload", async () => {
    const fixture = await loadFixture("reviews.txt.gz");
    const client = new RoutingClient({
      batchexecute: () => ({ status: 200, body: fixture }),
    });

    await reviews("com.whatsapp", { httpClient: client, count: 5, sort: "RATING", lang: "de", country: "de" });

    const request = client.seen[0]!;
    expect(request.url).toBe("https://play.google.com/_/PlayStoreUi/data/batchexecute?hl=de&gl=DE");
    expect(request.headers!["Content-Type"]).toBe("application/x-www-form-urlencoded");
    const payload = decodeFreq(request.body!);
    // [null, [2, sortId=3, [batch], null, nine nulls], ["com.whatsapp", 7]]
    expect(payload[0]).toBe(null);
    expect(payload[1]).toEqual([2, 3, [5], null, [null, null, null, null, null, null, null, null, null]]);
    expect(payload[2]).toEqual(["com.whatsapp", 7]);
  });

  test("follows the pagination token until count is reached", async () => {
    let batch = 0;
    const client = new RoutingClient({
      batchexecute: () => {
        batch += 1;
        if (batch === 1) return { status: 200, body: reviewsResponse(ids(50), "TOKEN-1") };
        if (batch === 2) return { status: 200, body: reviewsResponse(ids(50, 50), "TOKEN-2") };
        return { status: 200, body: reviewsResponse(ids(10, 100)) }; // no token
      },
    });

    // 100 reviews = exactly two full batches; third batch requested only if needed.
    const result = await reviews("com.example.app", { httpClient: client, count: 100 });

    expect(result.length).toBe(100);
    expect(result[0]!.reviewId).toBe("r-0");
    expect(result[99]!.reviewId).toBe("r-99");
    expect(client.seen.length).toBe(2);

    // Second request carries the token inside its batch spec.
    const payload = decodeFreq(client.seen[1]!.body!);
    expect(payload[1]).toEqual([2, 2, [50, null, "TOKEN-1"], null, [null, null, null, null, null, null, null, null, null]]);
  });

  test("stops on a final short batch without a token", async () => {
    const client = new RoutingClient({
      batchexecute: () => ({ status: 200, body: reviewsResponse(ids(17)) }),
    });

    const result = await reviews("com.example.app", { httpClient: client, count: 100 });

    expect(result.length).toBe(17);
    expect(client.seen.length).toBe(1);
  });

  test("stops on an empty batch", async () => {
    const client = new RoutingClient({
      batchexecute: () => ({ status: 200, body: reviewsResponse([], "TOKEN-1") }),
    });

    const result = await reviews("com.example.app", { httpClient: client, count: 100 });
    expect(result).toEqual([]);
    expect(client.seen.length).toBe(1);
  });

  test("stops on an unparseable response body", async () => {
    const client = new RoutingClient({
      batchexecute: () => ({ status: 200, body: "totally-not-batchexecute" }),
    });

    const result = await reviews("com.example.app", { httpClient: client, count: 100 });
    expect(result).toEqual([]);
    expect(client.seen.length).toBe(1);
  });

  test("maps HTTP 404 to ReviewsNotFoundError", async () => {
    const client = new RoutingClient({
      batchexecute: () => ({ status: 404, body: "not found" }),
    });

    await expect(reviews("com.example.missing", { httpClient: client, count: 10 })).rejects.toBeInstanceOf(
      ReviewsNotFoundError,
    );
    expect(client.seen.length).toBe(1);
  });

  test("rejects invalid inputs before any request", async () => {
    const client = new RoutingClient({});

    await expect(reviews("", { httpClient: client })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(reviews(undefined as unknown as string, { httpClient: client })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(reviews("x", { httpClient: client, count: 0 })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(reviews("x", { httpClient: client, count: 2.5 })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(
      reviews("x", { httpClient: client, sort: "OLDEST" as never }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await expect(reviews("x", { lang: "english" })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(reviews("x", { country: "usa" })).rejects.toBeInstanceOf(InvalidInputError);

    expect(client.seen.length).toBe(0);
  });

  test("uses the default count of 100 when omitted", async () => {
    let batch = 0;
    const client = new RoutingClient({
      batchexecute: () => {
        batch += 1;
        return { status: 200, body: reviewsResponse(ids(50), batch < 3 ? `TOKEN-${batch}` : undefined) };
      },
    });

    const result = await reviews("com.example.app", { httpClient: client });

    expect(result.length).toBe(100);
    expect(client.seen.length).toBe(2);
  });
});

/** Generates `n` review ids offset by `start`. */
function ids(n: number, start = 0): string[] {
  return Array.from({ length: n }, (_, i) => `r-${start + i}`);
}
