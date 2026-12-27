import { describe, expect, it } from "vitest";
import { itemKey, MAX_ITEM_IMPORT_ROWS, planItemImport } from "./item-import";

describe("planItemImport", () => {
  it("reads an English header in any column order, with optional columns", () => {
    const csv = "Unit,Name,Selling price,Cost,Opening stock,Amharic\nbag,Sugar 50kg,\"4,200\",3900,12,ስኳር\nlitre,Oil,ብር 210,,,\n";
    const plan = planItemImport(csv, []);
    expect(plan.problems).toEqual([]);
    expect(plan.rows).toEqual([
      { line: 2, nameEn: "Sugar 50kg", nameAm: "ስኳር", nameOm: null, unit: "bag", price: 4200, cost: 3900, reorderLevel: 0, qty: 12 },
      { line: 3, nameEn: "Oil", nameAm: null, nameOm: null, unit: "litre", price: 210, cost: 0, reorderLevel: 0, qty: 0 },
    ]);
  });

  it("reads Amharic and Afaan Oromo headers", () => {
    expect(planItemImport("የእቃ ስም;መለኪያ;ዋጋ;ብዛት\nዱቄት 25kg;ኩንታል;1800;4", []).rows[0]).toMatchObject({ nameEn: "ዱቄት 25kg", unit: "ኩንታል", price: 1800, qty: 4 });
    expect(planItemImport("maqaa meeshaa\tsafartuu\tgatii\nSaamunaa\tkaartoonii\t950", []).rows[0]).toMatchObject({
      nameEn: "Saamunaa",
      unit: "kaartoonii",
      price: 950,
    });
  });

  it("takes name, unit, price, cost, quantity in that order without a header", () => {
    expect(planItemImport("Soap,carton,950,800,20", []).rows).toEqual([
      { line: 1, nameEn: "Soap", nameAm: null, nameOm: null, unit: "carton", price: 950, cost: 800, reorderLevel: 0, qty: 20 },
    ]);
  });

  it("skips lines with a reason, and items already in the list or twice in the file", () => {
    const csv = ["name,unit,price,qty", "S,bag,10,", "Rice,,10,", "Rice,bag,,", "Rice,bag,ten,", "Rice,bag,10,-1", "rice  ,kg,12,", "Pasta,pack,30,", "PASTA,pack,31,"].join("\n");
    const plan = planItemImport(csv, ["Rice"]);
    expect(plan.rows.map((r) => r.nameEn)).toEqual(["Pasta"]);
    expect(plan.problems).toEqual([
      { line: 2, problem: "name" },
      { line: 3, problem: "unit" },
      { line: 4, problem: "price" },
      { line: 5, problem: "price" },
      { line: 6, problem: "number" },
      { line: 7, problem: "alreadyAnItem" },
      { line: 9, problem: "duplicateInFile" },
    ]);
  });

  it("stops at the row limit and says so", () => {
    const lines = Array.from({ length: MAX_ITEM_IMPORT_ROWS + 3 }, (_, i) => `Item ${i},pc,1`);
    const plan = planItemImport(lines.join("\n"), []);
    expect(plan.rows).toHaveLength(MAX_ITEM_IMPORT_ROWS);
    expect(plan.tooMany).toBe(true);
  });

  it("matches names regardless of case and spacing", () => {
    expect(itemKey("  Sugar   50KG ")).toBe("sugar 50kg");
  });
});

it("reads prices with a decimal comma", () => {
  expect(JSON.stringify(planItemImport('name,unit,price,cost\nSoap,pc,"45,5","ብር 40,25"\n', []))).toMatch(/45\.5.*40\.25|40\.25.*45\.5/);
});
