import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrast, themes, token } from "./galmee/contrast";

// Wholesale's own pair, on top of the kit's token checks: the jerrycan band keeps its yellow in the dark theme,
// so the text on it must stay dark there too.
const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");

describe("jerrycan band", () => {
  const { light, dark } = themes(css);
  it.each([
    ["light", light],
    ["dark", dark],
  ])("text on the band meets 4.5:1 in the %s theme", (_name, t) => {
    expect(contrast(token(t, "on-jerrycan"), token(t, "jerrycan"))).toBeGreaterThanOrEqual(4.5);
  });
});

// The tarp is the trade colour itself, which is too dark on dark paper; it stays a background (with white
// text on it). Text and selected borders use `primary`, which the dark theme lifts.
describe("tarp", () => {
  it("is never used for text or borders", async () => {
    const { readdirSync } = await import("node:fs");
    const root = fileURLToPath(new URL("..", import.meta.url));
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"));
    const offenders = files.filter((f) => /\b(text|border)-tarp\b/.test(readFileSync(`${root}/${f}`, "utf8")));
    expect(offenders).toEqual([]);
  });
});
