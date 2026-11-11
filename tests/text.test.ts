import { describe, expect, test } from "bun:test";
import { decodeHtmlEntities, unescapeText } from "../src/utils/text";

describe("decodeHtmlEntities", () => {
  test("decodes numeric and hex entities", () => {
    expect(decodeHtmlEntities("&#65;&#x42;")).toBe("AB");
  });

  test("decodes common named entities", () => {
    expect(decodeHtmlEntities("&lt;a&gt; &amp; &quot;b&quot;")).toBe('<a> & "b"');
    expect(decodeHtmlEntities("&nbsp;")).toBe("\u00a0");
  });

  test("leaves unknown entities untouched", () => {
    expect(decodeHtmlEntities("&fakeentity;")).toBe("&fakeentity;");
  });

  test("survives malformed entities", () => {
    expect(decodeHtmlEntities("&#xZZ;")).toBe("&#xZZ;");
    expect(decodeHtmlEntities("&")).toBe("&");
  });
});

describe("unescapeText", () => {
  test("converts <br> variants to newlines and strips inline tags", () => {
    expect(unescapeText("Hello <b>world</b><br/>Bye")).toBe("Hello world\nBye");
  });

  test("decodes entities and trims", () => {
    expect(unescapeText("  A &amp; B  ")).toBe("A & B");
  });

  test("removes any remaining tags", () => {
    expect(unescapeText("<a href=\"x\">link</a>")).toBe("link");
  });

  test("returns undefined for nullish input", () => {
    expect(unescapeText(null)).toBeUndefined();
    expect(unescapeText(undefined)).toBeUndefined();
    expect(unescapeText("")).toBe("");
  });
});
