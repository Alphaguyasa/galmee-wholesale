import { MAX_IMPORT_CHARS, parseCsv } from "@/lib/customer-import";
import { plainNumber } from "@/lib/galmee/typed-number";

/** Most items one import may add (the demo shop has 60; a big wholesaler a few hundred). */
export const MAX_ITEM_IMPORT_ROWS = 500;

export type ItemImportRow = {
  line: number;
  nameEn: string;
  nameAm: string | null;
  nameOm: string | null;
  unit: string;
  price: number;
  cost: number;
  reorderLevel: number;
  /** Opening stock; 0 when the file has none. */
  qty: number;
};

export type ItemImportProblem = "name" | "otherName" | "unit" | "price" | "number" | "duplicateInFile" | "alreadyAnItem";

type Columns = { nameEn: number; nameAm: number; nameOm: number; unit: number; price: number; cost: number; reorderLevel: number; qty: number };

export type ItemImportPlan = {
  rows: ItemImportRow[];
  problems: { line: number; problem: ItemImportProblem }[];
  /** True when the file had more rows than one import may add (the extra rows are not in `rows`). */
  tooMany: boolean;
  /** Which column each field came from, or -1 when missing. */
  columns: Columns;
};

const HEADERS: Record<keyof Columns, readonly string[]> = {
  nameEn: ["name", "item", "product", "name (english)", "english name", "ስም", "የእቃ ስም", "እቃ", "maqaa", "meeshaa", "maqaa meeshaa"],
  nameAm: ["amharic", "amharic name", "name (amharic)", "name_am", "በአማርኛ", "የአማርኛ ስም", "amaariffaan"],
  nameOm: ["oromo", "afaan oromo", "oromo name", "name (afaan oromo)", "name_om", "በኦሮምኛ", "afaan oromoon"],
  unit: ["unit", "measure", "መለኪያ", "ዩኒት", "safartuu", "yuunitii"],
  price: ["price", "selling price", "sale price", "ዋጋ", "የመሸጫ ዋጋ", "gatii", "gatii gurgurtaa"],
  cost: ["cost", "buying price", "purchase price", "የግዢ ዋጋ", "ወጪ", "gatii bittaa", "baasii"],
  reorderLevel: ["reorder", "reorder level", "minimum", "min", "ዝቅተኛ", "የማዘዣ ደረጃ", "xiqqaa", "sadarkaa ajajaa"],
  qty: ["qty", "quantity", "stock", "in stock", "opening stock", "ብዛት", "ያለ ብዛት", "ክምችት", "baay'ina", "kuusaa"],
};

/** Without a header row the columns are taken in this order. */
const POSITIONAL: Columns = { nameEn: 0, unit: 1, price: 2, cost: 3, qty: 4, nameAm: -1, nameOm: -1, reorderLevel: -1 };

function findColumns(header: string[]): Columns | null {
  const norm = header.map((h) => h.trim().toLowerCase().replace(/\s+/g, " "));
  const find = (names: readonly string[]) => norm.findIndex((h) => names.includes(h));
  const cols = Object.fromEntries(Object.entries(HEADERS).map(([k, names]) => [k, find(names)])) as Columns;
  return cols.nameEn >= 0 ? cols : null;
}

/** A plain amount or count ("1,250", "ብር 300", "45.5"); null when empty, "bad" when not a number. */
function parseAmount(raw: string, max: number): number | null | "bad" {
  const v = plainNumber(raw.replace(/\s/g, "").replace(/^(etb|birr|ብር)/i, "").replace(/(etb|birr|ብር)$/i, ""));
  if (v === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return "bad";
  const n = Number(v);
  return n <= max ? n : "bad";
}

/** Lower-case, single-spaced, so "Sugar  1kg" and "sugar 1kg" are the same item. */
export function itemKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

const cleanName = (s: string) => s.trim().replace(/\s+/g, " ");

/**
 * Reads an item list exported from Excel or Google Sheets as CSV, checked the same way as the
 * add-item form (name 2-120 letters, a unit, a selling price). A header row naming the columns
 * (English, Amharic or Afaan Oromo) is used when present; otherwise the columns are name, unit,
 * price, cost, quantity in stock. An item whose name is already in the list, or twice in the
 * file, is skipped.
 */
export function planItemImport(text: string, existingNames: readonly string[]): ItemImportPlan {
  const all = parseCsv(text.slice(0, MAX_IMPORT_CHARS));
  const header = all.length > 0 ? findColumns(all[0]) : null;
  const columns = header ?? POSITIONAL;
  const firstData = header ? 1 : 0;

  const known = new Set(existingNames.map(itemKey));
  const inFile = new Set<string>();
  const rows: ItemImportRow[] = [];
  const problems: ItemImportPlan["problems"] = [];
  let tooMany = false;

  for (let i = firstData; i < all.length; i++) {
    const cells = all[i];
    const line = i + 1;
    const get = (col: number) => (col >= 0 ? (cells[col] ?? "") : "");

    const nameEn = cleanName(get(columns.nameEn));
    if (nameEn.length < 2 || nameEn.length > 120) {
      problems.push({ line, problem: "name" });
      continue;
    }
    const nameAm = cleanName(get(columns.nameAm)) || null;
    const nameOm = cleanName(get(columns.nameOm)) || null;
    if ((nameAm && nameAm.length > 120) || (nameOm && nameOm.length > 120)) {
      problems.push({ line, problem: "otherName" });
      continue;
    }
    const unit = cleanName(get(columns.unit));
    if (unit.length < 1 || unit.length > 20) {
      problems.push({ line, problem: "unit" });
      continue;
    }
    const price = parseAmount(get(columns.price), 100_000_000);
    if (price === null || price === "bad") {
      problems.push({ line, problem: "price" });
      continue;
    }
    const cost = parseAmount(get(columns.cost), 100_000_000);
    const reorderLevel = parseAmount(get(columns.reorderLevel), 10_000_000);
    const qty = parseAmount(get(columns.qty), 10_000_000);
    if (cost === "bad" || reorderLevel === "bad" || qty === "bad") {
      problems.push({ line, problem: "number" });
      continue;
    }
    const key = itemKey(nameEn);
    if (known.has(key)) {
      problems.push({ line, problem: "alreadyAnItem" });
      continue;
    }
    if (inFile.has(key)) {
      problems.push({ line, problem: "duplicateInFile" });
      continue;
    }
    if (rows.length >= MAX_ITEM_IMPORT_ROWS) {
      tooMany = true;
      break;
    }
    inFile.add(key);
    rows.push({ line, nameEn, nameAm, nameOm, unit, price, cost: cost ?? 0, reorderLevel: reorderLevel ?? 0, qty: qty ?? 0 });
  }
  return { rows, problems, tooMany, columns };
}
