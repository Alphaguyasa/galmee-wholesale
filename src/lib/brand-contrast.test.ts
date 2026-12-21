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
