import { describe, expect, test } from "bun:test";
import { cleanJsonString, alternativeJsonClean } from "../src/utils/json";

describe("cleanJsonString", () => {
  test("repairs a ds:5 object literal into valid JSON", () => {
    const raw = `{key: 'ds:5', hash: '13', data:[1, 2, undefined, NaN], sideChannel: {}}`;
    const repaired = cleanJsonString(raw);
    const parsed = JSON.parse(repaired) as Record<string, unknown>;

    expect(parsed["key"]).toBe("ds:5");
    expect(parsed["hash"]).toBe("13");
    expect(parsed["data"]).toEqual([1, 2, null, null]);
    expect("sideChannel" in parsed).toBe(false);
  });

  test("inserts commas between adjacent arrays and objects", () => {
    const repaired = cleanJsonString(`{key: 'ds:1', hash: '1', data:[[1] [2] {a: 1} {b: 2}]}`);
    const parsed = JSON.parse(repaired) as { data: unknown };
    expect(parsed.data).toEqual([[1], [2], { a: 1 }, { b: 2 }]);
  });

  test("quotes bare price values", () => {
    const repaired = cleanJsonString(`{price: $1.99, other: $0.49}`);
    expect(JSON.parse(repaired)).toEqual({ price: "$1.99", other: "$0.49" });
  });

  test("stringifies numeric version values", () => {
    const repaired = cleanJsonString(`{version: 137, name: "x"}`);
    expect(JSON.parse(repaired)).toEqual({ version: "137", name: "x" });
  });

  test("removes trailing commas and collapses duplicates", () => {
    expect(JSON.parse(cleanJsonString(`{a: 1,, b: 2,}`))).toEqual({ a: 1, b: 2 });
    expect(JSON.parse(cleanJsonString(`[1, 2, 3,]`))).toEqual([1, 2, 3]);
  });

  test("leaves valid JSON untouched", () => {
    const valid = `{"key": "ds:5", "data": [1, 2, 3]}`;
    expect(JSON.parse(cleanJsonString(valid))).toEqual({ key: "ds:5", data: [1, 2, 3] });
  });
});

describe("alternativeJsonClean", () => {
  test("extracts the data array by bracket matching and wraps it", () => {
    const raw = `garbage prefix data: [1, [2, 3], "x", ["]] inside string"]] trailing garbage`;
    const repaired = alternativeJsonClean(raw);
    const parsed = JSON.parse(repaired) as { key: string; hash: string; data: unknown };

    expect(parsed.key).toBe("ds:5");
    expect(parsed.hash).toBe("13");
    expect(parsed.data).toEqual([1, [2, 3], "x", ["]] inside string"]]);
  });

  test("falls back to basic cleaning when no data array is found", () => {
    const repaired = alternativeJsonClean(`{a: 1, b: NaN}`);
    expect(JSON.parse(repaired)).toEqual({ a: 1, b: null });
  });
});
