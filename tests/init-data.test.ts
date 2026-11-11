import { describe, expect, test } from "bun:test";
import { extractInitDataCallback } from "../src/utils/init-data";

const PAGE = `
<html><head></head><body>
<script>AF_initDataCallback({key: 'ds:1', hash: '1', data:[[]], sideChannel: {}});</script>
<script>AF_initDataCallback({key: 'ds:5', hash: '13', data:[1, 2, {nested: {}}], sideChannel: {}});</script>
<script>AF_initDataCallback({key: 'ds:3', hash: '7', data:["dev"]});</script>
</body></html>
`;

describe("extractInitDataCallback", () => {
  test("extracts the ds:5 payload via the anchored pattern", () => {
    const raw = extractInitDataCallback(PAGE, "ds:5");
    expect(raw).toBeDefined();
    expect(raw!.includes("key: 'ds:5'")).toBe(true);
    // The full object is captured — nested braces do not truncate it.
    expect(raw!.endsWith("}")).toBe(true);
    expect(raw!.length).toBeGreaterThan(40);
  });

  test("extracts other dataset keys", () => {
    expect(extractInitDataCallback(PAGE, "ds:3")!.includes("dev")).toBe(true);
    expect(extractInitDataCallback(PAGE, "ds:1")!.includes("key: 'ds:1'")).toBe(true);
  });

  test("returns undefined for missing keys", () => {
    expect(extractInitDataCallback(PAGE, "ds:9")).toBeUndefined();
    expect(extractInitDataCallback("", "ds:5")).toBeUndefined();
  });

  test("matches with double-quoted keys too", () => {
    const html = `<script>AF_initDataCallback({key: "ds:5", hash: "13", data:[1]});</script>`;
    expect(extractInitDataCallback(html, "ds:5")!.includes('key: "ds:5"')).toBe(true);
  });

  test("extracted payload repairs into valid JSON", async () => {
    const { cleanJsonString } = await import("../src/utils/json");
    const raw = extractInitDataCallback(PAGE, "ds:5")!;
    const parsed = JSON.parse(cleanJsonString(raw)) as { key: string; data: unknown };
    expect(parsed.key).toBe("ds:5");
    expect(parsed.data).toEqual([1, 2, { nested: {} }]);
  });
});
