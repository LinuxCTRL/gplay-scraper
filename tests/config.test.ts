import { describe, expect, test } from "bun:test";
import {
  DEFAULTS,
  DEFAULT_IMAGE_SIZE,
  IMAGE_SIZES,
  USER_AGENTS,
  getHeaders,
  getImageSize,
  randomUserAgent,
} from "../src/config";
import { RateLimiter } from "../src/http/rate-limiter";

describe("config", () => {
  test("image sizes map to googleusercontent parameters", () => {
    expect(IMAGE_SIZES.SMALL).toBe("w512");
    expect(IMAGE_SIZES.MEDIUM).toBe("w1024");
    expect(IMAGE_SIZES.LARGE).toBe("w2048");
    expect(IMAGE_SIZES.ORIGINAL).toBe("w9999");
  });

  test("getImageSize resolves names case-insensitively and falls back", () => {
    expect(getImageSize("LARGE")).toBe("w2048");
    expect(getImageSize("small")).toBe("w512");
    expect(getImageSize()).toBe(IMAGE_SIZES[DEFAULT_IMAGE_SIZE]);
    expect(getImageSize("not-a-size")).toBe(IMAGE_SIZES[DEFAULT_IMAGE_SIZE]);
  });

  test("getHeaders returns a random user agent from the pool", () => {
    const headers = getHeaders();
    expect(headers["User-Agent"]).toBeDefined();
    expect(USER_AGENTS).toContain(headers["User-Agent"]!);
    expect(randomUserAgent()).toContain("Mozilla");
  });

  test("getHeaders honours an explicit user agent", () => {
    expect(getHeaders("custom-agent")["User-Agent"]).toBe("custom-agent");
  });

  test("defaults match upstream config", () => {
    expect(DEFAULTS.timeoutMs).toBe(30_000);
    expect(DEFAULTS.rateLimitDelayMs).toBe(1_000);
    expect(DEFAULTS.retries).toBe(3);
    expect(DEFAULTS.reviewsBatchSize).toBe(50);
    expect(DEFAULTS.lang).toBe("en");
    expect(DEFAULTS.country).toBe("us");
  });
});

describe("RateLimiter", () => {
  test("serializes concurrent acquires with the configured delay", async () => {
    const limiter = new RateLimiter(60);
    const start = Date.now();
    await Promise.all([limiter.acquire(), limiter.acquire(), limiter.acquire()]);
    const elapsed = Date.now() - start;
    // Three acquisitions: two waits of ~60ms each.
    expect(elapsed).toBeGreaterThanOrEqual(110);
  });

  test("passes through instantly when disabled", async () => {
    const limiter = new RateLimiter(0);
    const start = Date.now();
    await limiter.acquire();
    await limiter.acquire();
    expect(Date.now() - start).toBeLessThan(20);
  });
});
