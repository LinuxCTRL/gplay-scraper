import { describe, expect, test } from "bun:test";
import { nestedLookup } from "../src/utils/nested";
import { parseInstalls } from "../src/utils/numbers";
import {
  parseReleaseDate,
  timestampToPlayDate,
  unixSecondsToIso,
  unixSecondsToPlayDate,
} from "../src/utils/dates";

describe("nestedLookup", () => {
  const data = { users: [{ name: "John" }, { name: "Jane" }], meta: { tags: ["a", "b"] } };

  test("navigates objects and arrays", () => {
    expect(nestedLookup(data, ["users", 1, "name"])).toBe("Jane");
    expect(nestedLookup(data, ["meta", "tags", 0])).toBe("a");
  });

  test("supports negative indices", () => {
    expect(nestedLookup(data, ["meta", "tags", -1])).toBe("b");
    expect(nestedLookup([1, 2, 3], [-1])).toBe(3);
  });

  test("returns undefined for broken paths instead of throwing", () => {
    expect(nestedLookup(data, ["users", 5, "name"])).toBeUndefined();
    expect(nestedLookup(data, ["missing", "path"])).toBeUndefined();
    expect(nestedLookup(data, ["users", 0, 5])).toBeUndefined();
    expect(nestedLookup(null, ["a"])).toBeUndefined();
    expect(nestedLookup(data, [])).toBe(data);
  });
});

describe("parseInstalls", () => {
  test("parses comma-grouped counts (upstream format)", () => {
    expect(parseInstalls("1,000,000+")).toBe(1_000_000);
    expect(parseInstalls("500,000")).toBe(500_000);
  });

  test("parses abbreviated counts", () => {
    expect(parseInstalls("10M+")).toBe(10_000_000);
    expect(parseInstalls("3.5K")).toBe(3_500);
    expect(parseInstalls("1B")).toBe(1_000_000_000);
  });

  test("passes numbers through", () => {
    expect(parseInstalls(12_345)).toBe(12_345);
  });

  test("returns undefined for garbage and nullish input", () => {
    expect(parseInstalls("invalid")).toBeUndefined();
    expect(parseInstalls("10 Mio.")).toBeUndefined();
    expect(parseInstalls(null)).toBeUndefined();
    expect(parseInstalls(undefined)).toBeUndefined();
  });
});

describe("dates", () => {
  test("parseReleaseDate handles the English %b %d, %Y format", () => {
    expect(parseReleaseDate("Jan 15, 2020")?.toISOString()).toBe("2020-01-15T00:00:00.000Z");
    expect(parseReleaseDate("Jul 4, 2013")?.toISOString()).toBe("2013-07-04T00:00:00.000Z");
  });

  test("parseReleaseDate rejects localized or malformed dates", () => {
    expect(parseReleaseDate("15 janv. 2020")).toBeUndefined();
    expect(parseReleaseDate("invalid date")).toBeUndefined();
    expect(parseReleaseDate(null)).toBeUndefined();
  });

  test("unixSecondsToIso converts to ISO-8601", () => {
    expect(unixSecondsToIso(1_642_780_800)).toBe("2022-01-21T16:00:00.000Z");
    expect(unixSecondsToIso(0)).toBeUndefined();
    expect(unixSecondsToIso(null)).toBeUndefined();
  });

  test("unixSecondsToPlayDate formats like the Play Store", () => {
    expect(unixSecondsToPlayDate(1_642_780_800)).toBe("Jan 21, 2022");
    expect(unixSecondsToPlayDate(1_689_945_600)).toBe("Jul 21, 2023");
  });

  test("timestampToPlayDate converts timestamps and passes everything else through", () => {
    expect(timestampToPlayDate(1_642_780_800)).toBe("Jan 21, 2022");
    expect(timestampToPlayDate("Jan 21, 2022")).toBe("Jan 21, 2022");
    expect(timestampToPlayDate(42)).toBe(42);
  });
});
