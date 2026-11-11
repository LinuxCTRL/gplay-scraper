import { describe, expect, test } from "bun:test";
import {
  AppNotFoundError,
  DataParsingError,
  GPlayScraperError,
  HttpStatusError,
  InvalidInputError,
  NetworkError,
  NotFoundError,
  RateLimitError,
  TimeoutError,
} from "../src/errors";

describe("error hierarchy", () => {
  test("all errors extend GPlayScraperError", () => {
    for (const error of [
      new InvalidInputError("bad"),
      new NetworkError("down"),
      new TimeoutError("https://x", 30_000),
      new HttpStatusError(500, "https://x"),
      new RateLimitError("https://x"),
      new DataParsingError("broken"),
      new AppNotFoundError("com.x"),
    ]) {
      expect(error).toBeInstanceOf(GPlayScraperError);
      expect(error).toBeInstanceOf(Error);
    }
  });

  test("names are set for correct discrimination", () => {
    expect(new AppNotFoundError("com.x").name).toBe("AppNotFoundError");
    expect(new NetworkError("down").name).toBe("NetworkError");
  });

  test("cause chaining works", () => {
    const cause = new Error("root cause");
    const error = new NetworkError("wrapped", { cause });
    expect(error.cause).toBe(cause);
  });

  test("network errors are retryable by default", () => {
    expect(new NetworkError("x").retryable).toBe(true);
    expect(new TimeoutError("https://x", 10).retryable).toBe(true);
  });

  test("status codes drive retryability", () => {
    expect(new HttpStatusError(500, "https://x").retryable).toBe(true);
    expect(new HttpStatusError(503, "https://x").retryable).toBe(true);
    expect(new HttpStatusError(429, "https://x").retryable).toBe(true);
    expect(new HttpStatusError(403, "https://x").retryable).toBe(true);
    expect(new HttpStatusError(404, "https://x").retryable).toBe(false);
    expect(new HttpStatusError(400, "https://x").retryable).toBe(false);
  });

  test("not found errors expose resource and id", () => {
    const error = new AppNotFoundError("com.whatsapp");
    expect(error).toBeInstanceOf(NotFoundError);
    expect(error.resource).toBe("app");
    expect(error.id).toBe("com.whatsapp");
    expect(error.retryable).toBe(false);
  });
});
