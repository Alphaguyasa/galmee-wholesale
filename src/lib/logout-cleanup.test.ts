import { describe, expect, it } from "vitest";
import { canLogOut, clearCachedPages } from "./logout-cleanup";

function fakeStorage(caches: Record<string, string[]>) {
  const store = new Map(Object.entries(caches).map(([k, v]) => [k, new Set(v)]));
  return {
    store,
    async keys() {
      return [...store.keys()];
    },
    async open(name: string) {
      const set = store.get(name)!;
      return {
        async keys() {
          return [...set].map((url) => ({ url }));
        },
        async delete(r: { url: string }) {
          return set.delete(r.url);
        },
      };
    },
  };
}

describe("clearCachedPages", () => {
  it("removes cached pages but keeps the offline notice and build assets", async () => {
    const s = fakeStorage({
      "galmee-shell-v1": [
        "https://x.test/offline.html",
        "https://x.test/am/customers",
        "https://x.test/am/customers/1f0c?sms=saved",
        "https://x.test/en",
      ],
      "galmee-assets-v1": ["https://x.test/_next/static/a.js"],
      "other-cache": ["https://x.test/am/customers"],
    });
    expect(await clearCachedPages(s)).toBe(3);
    expect([...s.store.get("galmee-shell-v1")!]).toEqual(["https://x.test/offline.html"]);
    expect(s.store.get("galmee-assets-v1")!.size).toBe(1);
    expect(s.store.get("other-cache")!.size).toBe(1);
  });

  it("does nothing when there is no page cache", async () => {
    expect(await clearCachedPages(fakeStorage({}))).toBe(0);
  });
});

describe("canLogOut", () => {
  it("waits while records are queued", () => {
    expect(canLogOut(0)).toBe(true);
    expect(canLogOut(2)).toBe(false);
  });
});
