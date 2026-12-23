import { describe, expect, it } from "vitest";
import { PICK_ROWS, pickRows, searchItems } from "./item-search";

const items = [{ id: "1", name: "Sugar 50 kg" }, { id: "2", name: "ስኳር 1 ኪሎ" }, { id: "3", name: "Cooking oil 5 L" }];

describe("searchItems", () => {
  it("finds every word in any order, any case, in any alphabet", () => {
    expect(searchItems(items, "KG  sug").map((i) => i.id)).toEqual(["1"]);
    expect(searchItems(items, "ስኳር").map((i) => i.id)).toEqual(["2"]);
    expect(searchItems(items, " ")).toHaveLength(3);
    expect(searchItems(items, "salt")).toEqual([]);
  });
});

describe("pickRows", () => {
  it("holds a first screenful of a long list and says how many there are", () => {
    const many = Array.from({ length: 800 }, (_, i) => ({ id: String(i), name: `Item ${i}` }));
    const r = pickRows(many, "", "");
    expect(r.shown).toHaveLength(PICK_ROWS);
    expect(r.count).toBe(800);
    expect(pickRows(many, "item 799", "").shown.map((i) => i.id)).toEqual(["799"]);
  });
  it("keeps the chosen item in the list whatever is typed", () => {
    expect(pickRows(items, "oil", "1").shown.map((i) => i.id)).toEqual(["1", "3"]);
    expect(pickRows(items, "sugar", "1").shown.map((i) => i.id)).toEqual(["1"]);
    expect(pickRows(items, "salt", "").shown).toEqual([]);
  });
});
