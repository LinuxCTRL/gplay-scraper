import { describe, expect, test } from "bun:test";
import { withImageSize } from "../src/utils/image-size";
import { InvalidInputError } from "../src/errors";
import { normalizeCountry, normalizeLang } from "../src/utils/lang-country";

describe("withImageSize", () => {
  test("appends the size parameter to bare URLs", () => {
    expect(withImageSize("https://play-lh.googleusercontent.com/abc", "LARGE")).toBe(
      "https://play-lh.googleusercontent.com/abc=w2048",
    );
  });

  test("replaces an existing size suffix", () => {
    expect(withImageSize("https://play-lh.googleusercontent.com/abc=w530-h288-p", "SMALL")).toBe(
      "https://play-lh.googleusercontent.com/abc=w512",
    );
    expect(withImageSize("https://play-lh.googleusercontent.com/abc=s256")).toBe(
      "https://play-lh.googleusercontent.com/abc=w1024",
    );
  });

  test("defaults to MEDIUM", () => {
    expect(withImageSize("https://x/abc")).toBe("https://x/abc=w1024");
  });

  test("returns undefined for empty input", () => {
    expect(withImageSize("")).toBeUndefined();
    expect(withImageSize(null)).toBeUndefined();
    expect(withImageSize(undefined)).toBeUndefined();
  });
});

describe("normalizeLang", () => {
  test("normalizes case and separators", () => {
    expect(normalizeLang("en")).toBe("en");
    expect(normalizeLang("PT-br")).toBe("pt-BR");
    expect(normalizeLang("zh_CN")).toBe("zh-CN");
    expect(normalizeLang("FIL")).toBe("fil");
  });

  test("falls back to the default when omitted", () => {
    expect(normalizeLang(undefined)).toBe("en");
    expect(normalizeLang()).toBe("en");
  });

  test("rejects malformed codes", () => {
    expect(() => normalizeLang("e")).toThrow(InvalidInputError);
    expect(() => normalizeLang("")).toThrow(InvalidInputError);
    expect(() => normalizeLang("english")).toThrow(InvalidInputError);
    expect(() => normalizeLang(123 as unknown as string)).toThrow(InvalidInputError);
  });
});

describe("normalizeCountry", () => {
  test("upper-cases valid codes", () => {
    expect(normalizeCountry("us")).toBe("US");
    expect(normalizeCountry("DE")).toBe("DE");
    expect(normalizeCountry("ma")).toBe("MA");
  });

  test("falls back to the default when omitted", () => {
    expect(normalizeCountry(undefined)).toBe("US");
  });

  test("rejects malformed codes", () => {
    expect(() => normalizeCountry("usa")).toThrow(InvalidInputError);
    expect(() => normalizeCountry("u")).toThrow(InvalidInputError);
    expect(() => normalizeCountry("")).toThrow(InvalidInputError);
    expect(() => normalizeCountry(1 as unknown as string)).toThrow(InvalidInputError);
  });
});
