import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { VERSION } from "../src/index";

describe("package", () => {
  test("exported VERSION matches package.json", () => {
    const pkg = JSON.parse(
      readFileSync(`${import.meta.dir}/../package.json`, "utf-8"),
    ) as { version: string };

    expect(VERSION).toBe(pkg.version);
  });
});
