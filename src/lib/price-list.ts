/** The printed price list handed to shops: items by name, optionally only those in stock, with both prices. */
export type PriceListItem = { id: string; name: string; unit: string; price: number; wholesalePrice: number | null; onHand: number };

export function priceListRows(items: PriceListItem[], opts: { inStockOnly: boolean; locale: string }): PriceListItem[] {
  const collator = new Intl.Collator(opts.locale === "am" ? "am" : opts.locale === "om" ? "om" : "en", { sensitivity: "base", numeric: true });
  return items
    .filter((i) => i.price > 0 || (i.wholesalePrice ?? 0) > 0) // an item without a price is not offered
    .filter((i) => !opts.inStockOnly || i.onHand > 0)
    .sort((a, b) => collator.compare(a.name, b.name));
}

/** Whether the sheet needs the wholesale column at all. */
export function hasWholesale(rows: PriceListItem[]): boolean {
  return rows.some((r) => r.wholesalePrice !== null && r.wholesalePrice !== r.price);
}
