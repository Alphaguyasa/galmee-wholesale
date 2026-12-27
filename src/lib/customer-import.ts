import { plainNumber } from "@/lib/galmee/typed-number";

/** Most rows one import may add (a wholesaler's notebook rarely holds more than a few hundred shops). */
export const MAX_IMPORT_ROWS = 500;
/** Largest file accepted, in characters (about 500 rows with long notes). */
export const MAX_IMPORT_CHARS = 200_000;

export type ImportRow = { line: number; name: string; phone: string | null; creditLimit: number | null };

export type ImportProblem =
  | "name"
  | "phone"
  | "creditLimit"
  | "duplicateInFile"
  | "alreadyACustomer"
  | "alreadyByName";

export type ImportPlan = {
  rows: ImportRow[];
  problems: { line: number; problem: ImportProblem }[];
  /** True when the file had more rows than one import may add (the extra rows are not in `rows`). */
  tooMany: boolean;
  /** Which column each field came from, or -1 when missing. */
  columns: { name: number; phone: number; creditLimit: number };
};

/** Splits CSV text into rows of cells (RFC 4180 quotes; comma, semicolon or tab, whichever the first line uses). */
export function parseCsv(text: string): string[][] {
  const body = text.replace(/^﻿/, "");
  const firstLine = body.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  const delimiter = counts.reduce((best, c) => (c[1] > best[1] ? c : best), counts[0])[0];

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"') {
        if (body[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && body[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const HEADERS: Record<keyof ImportPlan["columns"], readonly string[]> = {
  name: ["name", "customer", "shop", "ስም", "የደንበኛ ስም", "ደንበኛ", "maqaa", "maqaa maamilaa", "maamila"],
  phone: ["phone", "phone number", "mobile", "tel", "ስልክ", "ስልክ ቁጥር", "bilbila", "lakkoofsa bilbilaa"],
  creditLimit: ["credit limit", "limit", "የዱቤ ገደብ", "ገደብ", "daangaa liqaa", "daangaa"],
};

function findColumns(header: string[]): ImportPlan["columns"] | null {
  const norm = header.map((h) => h.trim().toLowerCase().replace(/\s+/g, " "));
  const find = (names: readonly string[]) => norm.findIndex((h) => names.includes(h));
  const cols = { name: find(HEADERS.name), phone: find(HEADERS.phone), creditLimit: find(HEADERS.creditLimit) };
  return cols.name >= 0 ? cols : null;
}

/**
 * An Ethiopian mobile or fixed number in the form the app stores (`09…`, `07…`, `011…` or `+251…`),
 * or null when it is not one. Spreadsheets often drop the leading 0, so 9 digits get it back.
 */
export function normalizePhone(raw: string): string | null {
  let v = raw.trim().replace(/[\s\-().]/g, "");
  if (/^251[1-9]\d{8}$/.test(v)) v = `+${v}`;
  else if (/^[1-9]\d{8}$/.test(v)) v = `0${v}`;
  return /^(\+251|0)[1-9]\d{8}$/.test(v) ? v : null;
}

/** The last 9 digits, so 0911…, +251911… and 911… count as the same number. */
export function phoneKey(phone: string): string {
  return phone.replace(/\D/g, "").slice(-9);
}

function parseLimit(raw: string): number | null | "bad" {
  const v = plainNumber(raw.replace(/\s/g, "").replace(/^(etb|birr|ብር)/i, ""));
  if (v === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return "bad";
  const n = Number(v);
  return n <= 100_000_000 ? n : "bad";
}

/**
 * Reads a customer list exported from Excel or Google Sheets as CSV. A header row naming the
 * columns (English, Amharic or Afaan Oromo) is used when present; otherwise the columns are taken
 * as name, phone, credit limit. Each good row is checked the same way as the add-customer form;
 * a number already used by a customer of this business, or twice in the file, is skipped.
 */
export function planImport(text: string, existingPhones: readonly string[], namesWithoutPhone: readonly string[] = []): ImportPlan {
  const all = parseCsv(text.slice(0, MAX_IMPORT_CHARS));
  const header = all.length > 0 ? findColumns(all[0]) : null;
  const columns = header ?? { name: 0, phone: 1, creditLimit: 2 };
  const firstData = header ? 1 : 0;

  const known = new Set(existingPhones.map(phoneKey));
  // Without a phone only the name can tell that the same file came a second time.
  const nameKey = (n: string) => n.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
  const knownNames = new Set(namesWithoutPhone.map(nameKey));
  const inFile = new Set<string>();
  const rows: ImportRow[] = [];
  const problems: ImportPlan["problems"] = [];
  let tooMany = false;

  for (let i = firstData; i < all.length; i++) {
    const cells = all[i];
    const line = i + 1;
    const get = (col: number) => (col >= 0 ? (cells[col] ?? "") : "");

    const name = get(columns.name).trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 120) {
      problems.push({ line, problem: "name" });
      continue;
    }
    const rawPhone = get(columns.phone).trim();
    const phone = rawPhone === "" ? null : normalizePhone(rawPhone);
    if (rawPhone !== "" && phone === null) {
      problems.push({ line, problem: "phone" });
      continue;
    }
    const creditLimit = parseLimit(get(columns.creditLimit));
    if (creditLimit === "bad") {
      problems.push({ line, problem: "creditLimit" });
      continue;
    }
    if (!phone && knownNames.has(nameKey(name))) {
      problems.push({ line, problem: "alreadyByName" });
      continue;
    }
    if (phone) {
      const key = phoneKey(phone);
      if (known.has(key)) {
        problems.push({ line, problem: "alreadyACustomer" });
        continue;
      }
      if (inFile.has(key)) {
        problems.push({ line, problem: "duplicateInFile" });
        continue;
      }
      inFile.add(key);
    }
    if (rows.length >= MAX_IMPORT_ROWS) {
      tooMany = true;
      break;
    }
    rows.push({ line, name, phone, creditLimit });
  }
  return { rows, problems, tooMany, columns };
}
