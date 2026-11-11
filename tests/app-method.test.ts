/**
 * `app()` method tests: orchestration, error mapping and the fallback-locale
 * refill — all offline via scripted HTTP clients.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { app } from "../src/methods/app";
import { AppNotFoundError, DataParsingError, InvalidInputError } from "../src/errors";
import type { HttpClient, HttpRequestOptions, HttpResponse } from "../src/http/types";
import type { AppInfo } from "../src/types/app";

/** Minimal synthetic ds:5 with optional rating fields. */
function syntheticDs5(withRatings: boolean): string {
  const inner: unknown[] = [];
  inner[0] = ["Fake App"];
  inner[1] = [["com.fake.app", 7]];
  if (withRatings) {
    inner[10] = ["Jan 1, 2020"]; // released
    inner[51] = [
      ["4.5", 4.5], // score at [1,2,51,0,1]
      [null, [null, 10], [null, 20], [null, 30], [null, 40], [null, 50]], // histogram
      [null, 1234], // ratings at [1,2,51,2,1]
      [null, 12], // reviews at [1,2,51,3,1]
    ];
  }
  // data[1][2] must hold the inner array for the [1, 2, …] spec paths.
  return `{key: 'ds:5', hash: '1', data:${JSON.stringify([null, [null, null, inner]])}}`;
}

/** Wraps a ds:5 literal into a page HTML. */
function pageFor(ds5: string): string {
  return `<html><script>AF_initDataCallback(${ds5});</script></html>`;
}

/** HTTP client routing requests by URL substring to canned bodies. */
class RoutingClient implements HttpClient {
  readonly name = "routing";
  readonly seen: Array<{ method: string; url: string }> = [];

  constructor(
    private readonly routes: Record<string, () => { status: number; body: string }>,
  ) {}

  async get(url: string): Promise<HttpResponse> {
    return this.handle("GET", url);
  }

  async post(url: string): Promise<HttpResponse> {
    return this.handle("POST", url);
  }

  private handle(method: string, url: string): HttpResponse {
    this.seen.push({ method, url });
    for (const [needle, respond] of Object.entries(this.routes)) {
      if (url.includes(needle)) {
        const { status, body } = respond();
        return { status, body, headers: {}, url };
      }
    }
    return { status: 404, body: "not routed", headers: {}, url };
  }
}

describe("app()", () => {
  test("returns full AppInfo from the fixture page", async () => {
    const html = await loadFixture("app.html.gz");
    const client = new RoutingClient({ "id=com.whatsapp": () => ({ status: 200, body: html }) });

    const info = await app("com.whatsapp", { httpClient: client });

    expect(info.appId).toBe("com.whatsapp");
    expect(info.title).toBe("WhatsApp");
    expect(info.developer).toBe("WhatsApp LLC");
    expect(info.score).toBeCloseTo(4.62, 2);
    expect(info.histogram?.length).toBe(5);
    expect(info.icon).toMatch(/=w1024$/);
  });

  test("applies the assets option to image URLs", async () => {
    const html = await loadFixture("app.html.gz");
    const client = new RoutingClient({ "id=com.whatsapp": () => ({ status: 200, body: html }) });

    const info = await app("com.whatsapp", { httpClient: client, assets: "LARGE" });
    expect(info.icon).toMatch(/=w2048$/);
  });

  test("maps HTTP 404 to AppNotFoundError", async () => {
    const client = new RoutingClient({ details: () => ({ status: 404, body: "not found" }) });

    const error = await app("com.example.nonexistent", { httpClient: client }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppNotFoundError);
    expect((error as AppNotFoundError).id).toBe("com.example.nonexistent");
  });

  test("rejects invalid input before any request", async () => {
    const client = new RoutingClient({});
    await expect(app("", { httpClient: client })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(app(undefined as unknown as string, { httpClient: client })).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    expect(client.seen.length).toBe(0);
  });

  test("rejects malformed locale options", async () => {
    await expect(app("com.whatsapp", { lang: "english" })).rejects.toBeInstanceOf(InvalidInputError);
    await expect(app("com.whatsapp", { country: "usa" })).rejects.toBeInstanceOf(InvalidInputError);
  });

  test("throws DataParsingError when the page has no ds:5 dataset", async () => {
    const client = new RoutingClient({ details: () => ({ status: 200, body: "<html>empty</html>" }) });

    await expect(app("com.whatsapp", { httpClient: client })).rejects.toBeInstanceOf(DataParsingError);
  });

  test("refills missing ratings via a locale-less fallback fetch", async () => {
    // Primary: no rating fields and no contact info → noLocale fallback.
    // Fallback URL omits hl/gl entirely, so it does not contain "hl=".
    const client = new RoutingClient({
      "hl=en": () => ({ status: 200, body: pageFor(syntheticDs5(false)) }),
      "id=com.fake.app": () => ({ status: 200, body: pageFor(syntheticDs5(true)) }),
    });

    const info = await app("com.fake.app", { httpClient: client, lang: "en", country: "us" });

    expect(info.score).toBe(4.5);
    expect(info.ratings).toBe(1234);
    expect(info.reviews).toBe(12);
    expect(info.histogram).toEqual([10, 20, 30, 40, 50]);

    // The fallback request dropped the locale params.
    const fallbackRequest = client.seen.find((r) => !r.url.includes("hl="));
    expect(fallbackRequest?.url).toContain("id=com.fake.app");
    expect(client.seen.length).toBe(2);
  });

  test("keeps primary data when the fallback fetch fails", async () => {
    // 404 on the fallback fetch: not retryable, fast failure, error swallowed.
    const client = new RoutingClient({
      "hl=en": () => ({ status: 200, body: pageFor(syntheticDs5(false)) }),
      "id=com.fake.app": () => ({ status: 404, body: "gone" }),
    });

    const info: AppInfo = await app("com.fake.app", { httpClient: client, lang: "en", country: "us" });

    expect(info.title).toBe("Fake App");
    expect(info.score).toBe(0); // zero-filled, fallback failed
    expect(client.seen.length).toBe(2);
  });

  test("normalizes locale params onto the request URL", async () => {
    const html = await loadFixture("app.html.gz");
    const client = new RoutingClient({ "hl=pt-BR&gl=BR": () => ({ status: 200, body: html }) });

    const info = await app("com.whatsapp", { httpClient: client, lang: "pt-br", country: "br" });
    expect(info.appId).toBe("com.whatsapp");
    expect(client.seen[0]!.url).toContain("hl=pt-BR");
    expect(client.seen[0]!.url).toContain("gl=BR");
  });
});
