/**
 * Reviews parser tests against the frozen WhatsApp oCPfdb fixture.
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { nestedLookup } from "../src/utils/nested";
import { parseReview, parseReviewsResponse } from "../src/core/parser/reviews-parser";

/** Builds a batchexecute response body wrapping an inner payload. */
function batchexecuteBody(inner: unknown): string {
  return `)]}'\n\n${JSON.stringify([["wrb.fr", "oCPfdb", JSON.stringify(inner), null, []]])}`;
}

describe("parseReviewsResponse (fixture)", () => {
  test("parses 50 reviews plus the pagination token", async () => {
    const dataset = parseReviewsResponse(await loadFixture("reviews.txt.gz"));

    expect(dataset.reviews.length).toBe(50);
    expect(dataset.token).toBeDefined();
    expect(typeof dataset.token).toBe("string");
    expect((dataset.token as string).length).toBeGreaterThan(20);
    expect(dataset.token).toStartWith("CscBIr4BARqI");
  });

  test("first review fields map correctly", async () => {
    const { reviews } = parseReviewsResponse(await loadFixture("reviews.txt.gz"));
    const first = reviews[0]!;

    expect(first.reviewId).toBe("72a335fa-505c-45c1-97ce-a036a67e4dbc");
    expect(first.userName).toBe("plate Silver");
    expect(first.userImage).toStartWith("https://play-lh.googleusercontent.com/");
    expect(first.score).toBe(5);
    expect(first.content).toBe("very good five star");
    expect(first.thumbsUpCount).toBe(0);
    expect(first.appVersion).toBe("2.26.43.76");
  });

  test("timestamps convert to ISO 8601 UTC strings", async () => {
    const { reviews } = parseReviewsResponse(await loadFixture("reviews.txt.gz"));
    const first = reviews[0]!;

    // Fixture pin: first review was written at Unix second 1794330287.
    expect(first.at).toBe(new Date(1794330287 * 1000).toISOString());
    expect(first.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    // Every review carries a timestamp.
    expect(reviews.every((r) => typeof r.at === "string")).toBe(true);
  });

  test("review content is HTML-escaped-free", async () => {
    const { reviews } = parseReviewsResponse(await loadFixture("reviews.txt.gz"));

    for (const review of reviews) {
      expect(review.content).not.toContain("<br>");
      expect(review.content).not.toContain("&amp;");
      expect(review.content).not.toContain("&#39;");
    }
    // At least one fixture review carries markup/entities in the raw text.
    const withContent = reviews.filter((r) => (r.content ?? "").length > 0);
    expect(withContent.length).toBeGreaterThan(40);
  });

  test("scores are integers between 1 and 5", async () => {
    const { reviews } = parseReviewsResponse(await loadFixture("reviews.txt.gz"));

    for (const review of reviews) {
      expect(Number.isInteger(review.score)).toBe(true);
      expect(review.score!).toBeGreaterThanOrEqual(1);
      expect(review.score!).toBeLessThanOrEqual(5);
    }
  });
});

describe("parseReviewsResponse (edge cases)", () => {
  test("returns an empty dataset for non-batchexecute bodies", () => {
    for (const body of ["", "garbage", "<html>oops</html>", ")]}'not-json"]) {
      const dataset = parseReviewsResponse(body);
      expect(dataset.reviews).toEqual([]);
      expect(dataset.token).toBeUndefined();
    }
  });

  test("returns an empty dataset when the RPC payload is null", () => {
    const dataset = parseReviewsResponse(`)]}'\n\n${JSON.stringify([["wrb.fr", "oCPfdb", null, null, []]])}`);
    expect(dataset.reviews).toEqual([]);
    expect(dataset.token).toBeUndefined();
  });

  test("returns an empty dataset when inner[0] is empty", () => {
    const dataset = parseReviewsResponse(batchexecuteBody([[], [null, "TOKEN"], null]));
    expect(dataset.reviews).toEqual([]);
    expect(dataset.token).toBeUndefined();
  });

  test("keeps the token only when it is a plain string", () => {
    // Token position: inner.at(-2).at(-1).
    const withToken = parseReviewsResponse(batchexecuteBody([[[]], [null, "TOKEN"], null]));
    expect(withToken.token).toBe("TOKEN");

    const listToken = parseReviewsResponse(batchexecuteBody([[[]], [null, ["not", "a", "string"]], null]));
    expect(listToken.token).toBeUndefined();

    const noTokenRow = parseReviewsResponse(batchexecuteBody([[[]], null, null]));
    expect(noTokenRow.token).toBeUndefined();

    const shortPayload = parseReviewsResponse(batchexecuteBody([[[]]]));
    expect(shortPayload.token).toBeUndefined();
  });

  test("skips unusable review tuples without dropping the rest", () => {
    const good = ["id-1", ["Alice", null], 5, null, "Great app", [1794330287, 0], 2];
    const inner = [[null, "not-a-review", good, 42], [null, "TOKEN"], null];

    const dataset = parseReviewsResponse(batchexecuteBody(inner));

    expect(dataset.reviews.length).toBe(1);
    expect(dataset.reviews[0]!.reviewId).toBe("id-1");
    expect(dataset.token).toBe("TOKEN");
  });
});

describe("parseReview", () => {
  test("maps every field of a full review tuple", () => {
    const tuple = [
      "uuid-1", // [0] reviewId
      ["Bob", [null, 2, [512, 512], [null, null, "https://img/bob"]]], // [1] user
      4, // [2] score
      null, // [3]
      "Nice &amp; stable<br>app", // [4] content
      [1794330287, 685000000], // [5] timestamp
      12, // [6] thumbs up
      null,
      null,
      ["dev-id", "Dev", null, [], "reply text", [1794330290, 0], 12345], // [9] reply (unused)
      "2.26.43.76", // [10] app version
    ];

    const review = parseReview(tuple)!;

    expect(review.reviewId).toBe("uuid-1");
    expect(review.userName).toBe("Bob");
    expect(review.userImage).toBe("https://img/bob");
    expect(review.score).toBe(4);
    expect(review.content).toBe("Nice & stable\napp");
    expect(review.at).toBe(new Date(1794330287 * 1000).toISOString());
    expect(review.thumbsUpCount).toBe(12);
    expect(review.appVersion).toBe("2.26.43.76");
    // Developer replies are not part of the model (upstream parity).
    expect("reply" in review).toBe(false);
  });

  test("returns undefined for tuples without a usable id", () => {
    expect(parseReview(null)).toBeUndefined();
    expect(parseReview(undefined)).toBeUndefined();
    expect(parseReview("nope")).toBeUndefined();
    expect(parseReview([])).toBeUndefined();
    expect(parseReview([null, ["Bob"], 5])).toBeUndefined();
    expect(parseReview([42, ["Bob"], 5])).toBeUndefined();
    expect(parseReview(["", ["Bob"], 5])).toBeUndefined();
  });

  test("tolerates sparse tuples", () => {
    const review = parseReview(["uuid-2"])!;

    expect(review.reviewId).toBe("uuid-2");
    expect(review.userName).toBeUndefined();
    expect(review.userImage).toBeUndefined();
    expect(review.score).toBeUndefined();
    expect(review.content).toBeUndefined();
    expect(review.at).toBeUndefined();
    expect(review.thumbsUpCount).toBeUndefined();
    expect(review.appVersion).toBeUndefined();
  });

  test("rejects non-numeric timestamps", () => {
    const review = parseReview(["uuid-3", null, 5, null, "text", ["not-a-number", 0], 0])!;
    expect(review.reviewId).toBe("uuid-3");
    expect(review.at).toBeUndefined();
  });
});
