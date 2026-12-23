import { describe, expect, it } from "vitest";
import { clearDraft, draftKey, KEEP_MS, readDraft, writeDraft, type SaleDraft } from "./sale-draft";

function memory(): Pick<Storage, "getItem" | "setItem" | "removeItem"> & { size: () => number } {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), size: () => m.size };
}
const sale: SaleDraft = { lines: [{ item: "a", qty: "2" }, { item: "b", qty: "1" }], method: "telebirr", clientRef: "r1", sent: false, paid: "50", due: "2026-12-30" };
const both = new Set(["a", "b"]);

describe("a sale being typed is remembered", () => {
  it("comes back as it was, for the same login and the same buyer only", () => {
    const m = memory();
    writeDraft("u1", "shop", sale, 0, m);
    expect(readDraft("u1", "shop", both, 1000, m)).toEqual(sale);
    expect(readDraft("u1", "cash", both, 1000, m)).toBeNull();
    expect(readDraft("u2", "shop", both, 1000, m)).toBeNull();
  });
  it("drops what can no longer be sold, and is gone after half a day", () => {
    const m = memory();
    writeDraft("u1", "shop", sale, 0, m);
    expect(readDraft("u1", "shop", new Set(["b"]), 1000, m)?.lines).toEqual([{ item: "b", qty: "1" }]);
    expect(readDraft("u1", "shop", new Set(), 1000, m)).toBeNull();
    expect(readDraft("u1", "shop", both, KEEP_MS + 1, m)).toBeNull();
  });
  it("a sale that was sent without an answer keeps every line, whatever its age", () => {
    const m = memory();
    writeDraft("u1", "shop", { ...sale, sent: true }, 0, m);
    expect(readDraft("u1", "shop", new Set(), KEEP_MS * 10, m)).toEqual({ ...sale, sent: true });
  });
  it("an empty form leaves nothing behind, nor does a cleared one", () => {
    const m = memory();
    writeDraft("u1", "shop", sale, 0, m);
    writeDraft("u1", "shop", { ...sale, lines: [{ item: "", qty: "" }] }, 0, m);
    expect(m.size()).toBe(0);
    writeDraft("u1", "shop", sale, 0, m);
    clearDraft("u1", "shop", m);
    expect(m.size()).toBe(0);
  });
  it("keeps an agreed price, and leaves out an empty one", () => {
    const m = memory();
    writeDraft("u1", "shop", { ...sale, lines: [{ item: "a", qty: "2", agreed: "95" }, { item: "b", qty: "1", agreed: "" }] }, 0, m);
    expect(readDraft("u1", "shop", both, 1, m)?.lines).toEqual([{ item: "a", qty: "2", agreed: "95" }, { item: "b", qty: "1" }]);
  });
  it("broken memory is ignored", () => {
    const m = memory();
    m.setItem(draftKey("u1", "shop"), "{oops");
    expect(readDraft("u1", "shop", both, 0, m)).toBeNull();
  });
});
