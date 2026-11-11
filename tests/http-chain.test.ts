import { describe, expect, test } from "bun:test";
import { FetchClient } from "../src/http/fetch-client";
import type { HttpRequestOptions, HttpResponse } from "../src/http/types";
import { HttpClientChain, type RetryInfo } from "../src/http/chain";
import { HttpStatusError, NetworkError } from "../src/errors";

function fakeResponse(body = "", status = 200, url = "https://play.google.test/"): HttpResponse {
  return { status, body, headers: {}, url };
}

/** Adapter with a scripted sequence of outcomes (responses or thrown errors). */
class ScriptedClient {
  readonly name: string;
  readonly seen: Array<{ method: string; url: string; headers: Record<string, string> }> = [];
  private step = 0;

  constructor(
    name: string,
    private readonly script: Array<() => HttpResponse | Error>,
  ) {
    this.name = name;
  }

  private next(): HttpResponse {
    const outcome = this.script[this.step] ?? this.script[this.script.length - 1];
    if (outcome === undefined) throw new Error("script exhausted");
    this.step++;
    const result = outcome();
    if (result instanceof Error) throw result;
    return result;
  }

  get(url: string, options: HttpRequestOptions = {}): Promise<HttpResponse> {
    this.seen.push({ method: "GET", url, headers: { ...options.headers } });
    return Promise.resolve(this.next());
  }

  post(url: string, _body: string, options: HttpRequestOptions = {}): Promise<HttpResponse> {
    this.seen.push({ method: "POST", url, headers: { ...options.headers } });
    return Promise.resolve(this.next());
  }
}

/** Chain preset with fast settings for tests. */
function testChain(clients: Array<ScriptedClient | HttpClientChain>, onRetry?: (i: RetryInfo) => void) {
  return new HttpClientChain({
    clients,
    retries: 2,
    rateLimitDelayMs: 0,
    backoffBaseMs: 1,
    onRetry,
  });
}

describe("HttpClientChain", () => {
  test("passes through 2xx responses and sets a user agent", async () => {
    const client = new ScriptedClient("ok", [() => fakeResponse("<html>hello</html>")]);
    const chain = testChain([client]);

    const response = await chain.get("https://play.google.test/app");

    expect(response.status).toBe(200);
    expect(response.body).toBe("<html>hello</html>");
    expect(client.seen[0]!.headers["User-Agent"]).toMatch(/Mozilla/);
  });

  test("retries retryable failures and succeeds", async () => {
    const client = new ScriptedClient("flaky", [
      () => new NetworkError("boom"),
      () => new NetworkError("boom again"),
      () => fakeResponse("finally"),
    ]);
    const retries: RetryInfo[] = [];
    const chain = testChain([client], (info) => retries.push(info));

    const response = await chain.get("https://play.google.test/app");

    expect(response.body).toBe("finally");
    expect(client.seen.length).toBe(3);
    expect(retries.length).toBe(2);
    expect(retries[0]!.client).toBe("flaky");
  });

  test("404 fails immediately without retries or fallback", async () => {
    const first = new ScriptedClient("a", [() => fakeResponse("not found", 404)]);
    const second = new ScriptedClient("b", [() => fakeResponse("should not happen")]);
    const chain = testChain([first, second]);

    await expect(chain.get("https://play.google.test/app")).rejects.toBeInstanceOf(HttpStatusError);
    expect(first.seen.length).toBe(1);
    expect(second.seen.length).toBe(0);
  });

  test("falls back to the next client when one keeps failing", async () => {
    const broken = new ScriptedClient("broken", [() => new NetworkError("down")]);
    const working = new ScriptedClient("working", [() => fakeResponse("from b")]);
    const chain = testChain([broken, working]);

    const response = await chain.get("https://play.google.test/app");

    expect(response.body).toBe("from b");
    expect(broken.seen.length).toBe(3); // initial + 2 retries
    expect(working.seen.length).toBe(1);
  });

  test("throws NetworkError with cause when every client fails", async () => {
    const broken = new ScriptedClient("broken", [() => new NetworkError("down")]);
    const worse = new ScriptedClient("worse", [() => new NetworkError("worse down")]);
    const chain = testChain([broken, worse]);

    const error = await chain.get("https://play.google.test/app").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(NetworkError);
    const message = (error as NetworkError).message;
    expect(message).toContain("All HTTP clients failed");
    expect((error as NetworkError).cause).toBeInstanceOf(NetworkError);
  });

  test("429 responses map to RateLimitError and are retried", async () => {
    const throttled = new ScriptedClient("throttled", [
      () => fakeResponse("", 429),
      () => fakeResponse("ok now"),
    ]);
    const chain = testChain([throttled]);

    const response = await chain.get("https://play.google.test/app");

    expect(response.body).toBe("ok now");
    expect(throttled.seen.length).toBe(2);
  });

  test("rate limit delay applies between consecutive requests", async () => {
    const client = new ScriptedClient("ok", [() => fakeResponse("a"), () => fakeResponse("b")]);
    const chain = new HttpClientChain({
      clients: [client],
      retries: 0,
      rateLimitDelayMs: 80,
      backoffBaseMs: 1,
    });

    const start = Date.now();
    await chain.get("https://play.google.test/1");
    await chain.get("https://play.google.test/2");
    expect(Date.now() - start).toBeGreaterThanOrEqual(75);
  });

  test("POST sends the body through to the adapter", async () => {
    const client = new ScriptedClient("ok", [() => fakeResponse("posted")]);
    const chain = testChain([client]);

    const response = await chain.post("https://play.google.test/rpc", "f.req=%5B%5D");

    expect(response.body).toBe("posted");
    expect(client.seen[0]!.method).toBe("POST");
  });
});

describe("FetchClient", () => {
  test("resolves responses with status, body and headers", async () => {
    const client = new FetchClient({
      fetchFn: async () => new Response("hello", { status: 200, headers: { "x-test": "1" } }),
    });

    const response = await client.get("https://play.google.test/app");

    expect(response.status).toBe(200);
    expect(response.body).toBe("hello");
    expect(response.headers["x-test"]).toBe("1");
  });

  test("resolves non-2xx responses (status policy belongs to the chain)", async () => {
    const client = new FetchClient({
      fetchFn: async () => new Response("missing", { status: 404 }),
    });

    const response = await client.get("https://play.google.test/nope");
    expect(response.status).toBe(404);
    expect(response.body).toBe("missing");
  });

  test("transport failures become NetworkError", async () => {
    const client = new FetchClient({
      fetchFn: async () => {
        throw new TypeError("fetch failed");
      },
    });

    const error = await client.get("https://play.google.test/x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NetworkError);
    expect((error as NetworkError).retryable).toBe(true);
  });

  test("timeouts become TimeoutError", async () => {
    const client = new FetchClient({
      fetchFn: async () => {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      },
    });

    const error = await client.get("https://play.google.test/x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NetworkError);
    expect((error as Error).name).toBe("TimeoutError");
  });

  test("sets a default form content-type for POST bodies", async () => {
    let captured: Record<string, string> | undefined;
    const client = new FetchClient({
      fetchFn: async (_url, init) => {
        captured = init?.headers as Record<string, string> | undefined;
        return new Response("");
      },
    });

    await client.post("https://play.google.test/rpc", "f.req=x");
    expect(captured?.["Content-Type"]).toContain("application/x-www-form-urlencoded");
  });
});
