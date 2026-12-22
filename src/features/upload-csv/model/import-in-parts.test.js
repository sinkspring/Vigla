import { describe, expect, test } from "vitest";
import { importCsv } from "./import.js";
import { importInParts } from "./import-in-parts.js";

describe("importInParts", () => {
  test.each([
    ["a valid file", "date,campaignId,spend,installs\n2026-10-01,unity:1,5,2"],
    ["an empty file", ""],
  ])("%s gives the same result as importCsv", async (_, text) => {
    expect(await importInParts(text, "vigla")).toEqual(importCsv(text));
  });

  test("a file longer than one part gives the same result as importCsv", async () => {
    const name = "x".repeat(2000);
    const rows = Array.from(
      { length: 600 },
      (_, i) => `2026-10-01,unity:${i},${name},5,2`,
    );
    const header = "date,campaignId,campaignName,spend,installs";
    const text = [header, ...rows].join("\n");

    expect(text.length).toBeGreaterThan(1_000_000);
    expect(await importInParts(text, "vigla")).toEqual(importCsv(text));
  });
});
