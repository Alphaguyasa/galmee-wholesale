/**
 * Logging out on a shared phone. The service worker keeps a copy of every page that was opened (so the app opens
 * without network), and those copies hold the business's customers and debts. On log out they are removed, so the
 * next person on the phone cannot open them, even in airplane mode. Only the offline notice page is kept.
 *
 * Money records still waiting in the offline queue were made by this user; sending them later under somebody
 * else's login would be wrong, so log out waits until they are sent.
 */
export const PAGE_CACHE_PREFIX = "galmee-shell-";
export const KEEP_PATHS = new Set(["/offline.html"]);

type CacheLike<R extends { url: string }> = {
  keys(): Promise<ReadonlyArray<R>>;
  delete(request: R): Promise<boolean>;
};
type CacheStorageLike<R extends { url: string }> = {
  keys(): Promise<string[]>;
  open(name: string): Promise<CacheLike<R>>;
};

/** Removes every cached page except the offline notice. Returns how many were removed. */
export async function clearCachedPages<R extends { url: string }>(storage: CacheStorageLike<R>): Promise<number> {
  let removed = 0;
  for (const name of await storage.keys()) {
    if (!name.startsWith(PAGE_CACHE_PREFIX)) continue;
    const cache = await storage.open(name);
    for (const request of await cache.keys()) {
      if (KEEP_PATHS.has(new URL(request.url).pathname)) continue;
      if (await cache.delete(request)) removed += 1;
    }
  }
  return removed;
}

/** Log out may go ahead only when nothing is waiting to be sent. */
export function canLogOut(pending: number): boolean {
  return pending === 0;
}
