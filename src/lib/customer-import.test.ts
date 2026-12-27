import { describe, expect, it } from "vitest";
import { MAX_IMPORT_ROWS, normalizePhone, parseCsv, planImport } from "./customer-import";

describe("parseCsv", () => {
  it("reads quotes, doubled quotes, CRLF and a byte order mark", () => {
    expect(parseCsv('﻿name,phone\r\n"Abdi, Shop","09 11 22 33 44"\r\n"Say ""hi""",\r\n')).toEqual([
      ["name", "phone"],
      ["Abdi, Shop", "09 11 22 33 44"],
      ['Say "hi"', ""],
    ]);
  });

  it("uses semicolons or tabs when the first line does", () => {
    expect(parseCsv("ስም;ስልክ\nለምለም;0911223344")).toEqual([
      ["ስም", "ስልክ"],
      ["ለምለም", "0911223344"],
    ]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("skips empty lines", () => {
    expect(parseCsv("a,b\n\n,\n1,2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("normalizePhone", () => {
  it("accepts the usual ways a number is written", () => {
    expect(normalizePhone("0911 22-33-44")).toBe("0911223344");
    expect(normalizePhone("911223344")).toBe("0911223344");
    expect(normalizePhone("251911223344")).toBe("+251911223344");
    expect(normalizePhone("+251 911 223344")).toBe("+251911223344");
  });

  it("refuses what is not an Ethiopian number", () => {
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("0011223344")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
  });
});

describe("planImport", () => {
  it("finds the columns by header in any order and language", () => {
    const plan = planImport("ገደብ,ስልክ,ስም\n5000,0911223344,ለምለም ሱቅ\n,,Hawi Kiosk\n", []);
    expect(plan.rows).toEqual([
      { line: 2, name: "ለምለም ሱቅ", phone: "0911223344", creditLimit: 5000 },
      { line: 3, name: "Hawi Kiosk", phone: null, creditLimit: null },
    ]);
    expect(plan.problems).toEqual([]);
  });

  it("takes name, phone, limit in that order when there is no header", () => {
    const plan = planImport("Tsegaye Shop,0912345678,\"10,000\"\n", []);
    expect(plan.rows).toEqual([{ line: 1, name: "Tsegaye Shop", phone: "0912345678", creditLimit: 10000 }]);
  });

  it("does not add the same file a second time, also where there is no phone", () => {
    const csv = "Name,Phone\nAbay Travel,0911000001\nSunrise  NGO,\n";
    const first = planImport(csv, []);
    expect(first.rows).toHaveLength(2);
    const again = planImport(csv, ["0911000001"], ["sunrise ngo"]);
    expect(again.rows).toEqual([]);
    expect(again.problems.map((x) => x.problem)).toEqual(["alreadyACustomer", "alreadyByName"]);
  });

  it("reports bad rows by line and skips numbers already used", () => {
    const csv = [
      "Name,Phone,Credit limit",
      "A,0911000001,",
      "Bontu,12345,",
      "Gemechu,0911000002,lots",
      "Mekdes,+251911000003,",
      "Mekdes again,0911000003,",
      "Lemlem,911000004,",
    ].join("\n");
    const plan = planImport(csv, ["0911000004"]);
    expect(plan.rows.map((r) => r.name)).toEqual(["Mekdes"]);
    expect(plan.problems).toEqual([
      { line: 2, problem: "name" },
      { line: 3, problem: "phone" },
      { line: 4, problem: "creditLimit" },
      { line: 6, problem: "duplicateInFile" },
      { line: 7, problem: "alreadyACustomer" },
    ]);
  });

  it("stops at the row limit and says so", () => {
    const csv = ["name", ...Array.from({ length: MAX_IMPORT_ROWS + 3 }, (_, i) => `Shop ${i}`)].join("\n");
    const plan = planImport(csv, []);
    expect(plan.rows).toHaveLength(MAX_IMPORT_ROWS);
    expect(plan.tooMany).toBe(true);
  });

  it("keeps a name that starts like a formula as plain text", () => {
    const plan = planImport("name\n=HYPERLINK(1)\n", []);
    expect(plan.rows[0].name).toBe("=HYPERLINK(1)");
  });
});

it("reads a limit with a decimal comma", () => {
  expect(JSON.stringify(planImport('Name,Phone,Credit limit\nAbay Shop,0911000001,"2500,50"\n', []))).toContain("2500.5");
});
