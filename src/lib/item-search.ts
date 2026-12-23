/** Short lists are quicker to scroll than to search. */
export const SEARCH_FROM = 15;
/** How many items the list on the sale holds at once; typing narrows it down. */
export const PICK_ROWS = 50;

const plain = (text: string) => text.toLocaleLowerCase().replace(/\s+/g, " ").trim();

/** Items whose name holds every word typed, in any order, in the order given. */
export function searchItems<T extends { name: string }>(items: readonly T[], typed: string): T[] {
  const words = plain(typed).split(" ").filter(Boolean);
  return words.length === 0 ? [...items] : items.filter((i) => words.every((w) => plain(i.name).includes(w)));
}

/** What the list shows: the first matches, and always the one already chosen, so typing never empties a line. */
export function pickRows<T extends { id: string; name: string }>(items: readonly T[], typed: string, chosen: string): { shown: T[]; count: number } {
  const found = searchItems(items, typed);
  const shown = found.slice(0, PICK_ROWS);
  const mine = chosen ? items.find((i) => i.id === chosen) : undefined;
  return { shown: mine && !shown.includes(mine) ? [mine, ...shown] : shown, count: found.length };
}
