/**
 * Suggest parser tests against the frozen IJ4APc fixture ("fitness", en/US).
 */

import { describe, expect, test } from "bun:test";
import { loadFixture } from "./helpers/load-fixture";
import { DataParsingError } from "../src/errors";
import { parseSuggestResponse } from "../src/core/parser/suggest-parser";

/**
 * Builds a suggest response body. The inner payload is `[row]` where
 * `row = [terms, token?, throttle?]` and each term tuple starts with the
 * term string — the shape served by the live RPC.
 */
function suggestBody(terms: unknown[] | null, rest: unknown[] = [], rpcId = "IJ4APc"): string {
  const inner = [[terms, ...rest]];
  return `)]}'\n\n${JSON.stringify([["wrb.fr", rpcId, JSON.stringify(inner), null, []]])}`;
}

/** Term tuple: term string followed by unused slots. */
function termTuple(term: string): unknown[] {
  return [term, null, [null, null, null, null, [null, null, "/store/search"]]];
}

describe("parseSuggestResponse (fixture)", () => {
  test("extracts the suggestion terms", async () => {
    const terms = parseSuggestResponse(await loadFixture("suggest.txt.gz"));

    expect(terms.length).toBeGreaterThanOrEqual(3);
    expect(terms[0]).toBe("fitness apps");
    expect(terms).toContain("fitness");
    for (const term of terms) {
      expect(typeof term).toBe("string");
      expect(term.length).toBeGreaterThan(0);
    }
  });

  test("fixture payload places terms at inner[0][0]", async () => {
    const body = await loadFixture("suggest.txt.gz");
    const outer = JSON.parse(body.slice(4).trim()) as unknown[][];
    const entry = outer.find((e) => Array.isArray(e) && e[1] === "IJ4APc");
    const inner = JSON.parse(entry![2] as string) as unknown[];

    // Row = [terms, [token], throttling hints].
    expect(Array.isArray(inner[0])).toBe(true);
    expect(inner[0]).toHaveLength(3);
    expect(Array.isArray((inner[0] as unknown[])[1])).toBe(true);

    const parsed = parseSuggestResponse(body);
    const rawTerms = ((inner[0] as unknown[])[0] as unknown[][]).map((t) => t[0]) as string[];
    expect(parsed).toEqual(rawTerms);
  });
});

describe("parseSuggestResponse (edge cases)", () => {
  test("returns [] for a null payload", () => {
    const body = `)]}'\n\n${JSON.stringify([["wrb.fr", "IJ4APc", null, null, []]])}`;
    expect(parseSuggestResponse(body)).toEqual([]);
  });

  test("returns [] when the terms slot is null (gibberish queries)", () => {
    // Live shape for queries with no suggestions: [null, [token], throttle].
    expect(
      parseSuggestResponse(suggestBody(null, [["CAhKAggD"], [null, [[172800], null, [604800]]]])),
    ).toEqual([]);
    expect(parseSuggestResponse(suggestBody(null))).toEqual([]);
  });

  test("keeps bare-string entries, drops null and non-string tuples", () => {
    expect(parseSuggestResponse(suggestBody([null, 42, "bare-term"]))).toEqual(["bare-term"]);
  });

  test("throws DataParsingError for non-batchexecute bodies", () => {
    for (const body of ["", "garbage", "<html>oops</html>", ")]}'not-json"]) {
      expect(() => parseSuggestResponse(body)).toThrowError(DataParsingError);
    }
  });

  test("throws DataParsingError for an empty payload array", () => {
    const empty = `)]}'\n\n${JSON.stringify([["wrb.fr", "IJ4APc", "[]", null, []]])}`;
    expect(() => parseSuggestResponse(empty)).toThrowError(DataParsingError);
  });

  test("throws DataParsingError when no RPC entry exists", () => {
    const noEntries = `)]}'\n\n${JSON.stringify([])}`;
    expect(() => parseSuggestResponse(noEntries)).toThrowError(DataParsingError);
  });

  test("skips unusable term tuples without dropping the rest", () => {
    expect(
      parseSuggestResponse(suggestBody([null, 42, termTuple("fitness apps"), termTuple("fitness")], ["TOKEN"])),
    ).toEqual(["fitness apps", "fitness"]);
  });

  test("falls back to the first entry when IJ4APc is absent", () => {
    expect(
      parseSuggestResponse(suggestBody([termTuple("fitness apps"), termTuple("fitness")], [], "otherRpc")),
    ).toEqual(["fitness apps", "fitness"]);
  });
});
