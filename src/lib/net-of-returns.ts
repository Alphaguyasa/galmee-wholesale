/**
 * What a sale line still counts for once part of it was brought back. Goods that came back were not used, so they must
 * not make the reorder list, a shop's usual order or its buying rhythm think they were.
 */
export function keptQty(line: { qty: number | null; wh_sale_return_lines?: { qty: number | null }[] | null }): number {
  const back = (line.wh_sale_return_lines ?? []).reduce((s, r) => s + Number(r.qty ?? 0), 0);
  return Math.max(0, Number(line.qty ?? 0) - back);
}
