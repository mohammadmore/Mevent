interface CacheItem {
  data: unknown;
  expiry: number;
}

const MAX_ENTRIES = 1000;

/** Small in-process TTL cache. Each server instance has its own copy. */
class TtlCache {
  private store = new Map<string, CacheItem>();
  readonly stats = { hits: 0, misses: 0, evictions: 0 };

  constructor() {
    setInterval(() => this.prune(), 60_000).unref();
  }

  get<T>(key: string): T | null {
    const item = this.store.get(key);
    if (item && Date.now() <= item.expiry) {
      this.stats.hits++;
      return item.data as T;
    }
    if (item) {
      this.store.delete(key);
      this.stats.evictions++;
    }
    this.stats.misses++;
    return null;
  }

  set(key: string, data: unknown, ttlMs: number): void {
    if (this.store.size >= MAX_ENTRIES && !this.store.has(key)) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
      this.stats.evictions++;
    }
    this.store.set(key, { data, expiry: Date.now() + ttlMs });
  }

  invalidate(...prefixes: string[]): void {
    for (const key of this.store.keys()) {
      if (prefixes.some((p) => key.startsWith(p))) this.store.delete(key);
    }
  }

  clear(): void {
    this.stats.evictions += this.store.size;
    this.store.clear();
  }

  entries() {
    const now = Date.now();
    return [...this.store].map(([key, item]) => ({
      key,
      expiresInSec: Math.max(0, Math.floor((item.expiry - now) / 1000)),
    }));
  }

  get size() {
    return this.store.size;
  }

  private prune() {
    const now = Date.now();
    for (const [key, item] of this.store) {
      if (now > item.expiry) {
        this.store.delete(key);
        this.stats.evictions++;
      }
    }
  }
}

export const cache = new TtlCache();

/** Call after anything that changes what event lists return. */
export const invalidateEvents = () => cache.invalidate('recommendations', 'nearby', 'chat_context', 'admin_stats');
