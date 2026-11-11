import { describe, expect, test } from "bun:test";
import { VERSION } from "../src/index";

describe("package", () => {
  test("exports a version", () => {
    expect(VERSION).toBe("0.1.0");
  });
});
