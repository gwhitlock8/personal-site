import { Redis } from "@upstash/redis";

// Storage for the admin area. By default it shares the site's existing Upstash
// database (the one holding public chat logs), with every key prefixed
// "admin:" so admin data never overlaps public data. The public code only
// touches its own keys (chats, leads, rate limits).
//
// Optional: to move admin data to its own database later, connect one in Vercel
// with the env var prefix "ADMIN" (ADMIN_KV_REST_API_URL / _TOKEN); it wins.
//
// For local testing only, ADMIN_STORE=memory keeps everything in process memory
// (lost on restart). Without any of these, admin features refuse to run rather
// than silently losing data.

export type Check = { kind: "get" | "list" | "members"; key: string; value: string | string[] | null };
export type Write = { kind: "set" | "remove" | "index" | "push" | "delete"; key: string; value: string; score?: number };

export interface AdminKV {
  compareWrite(checks: Check[], writes: Write[]): Promise<boolean>;
  get(key: string): Promise<string | null>;
  mget(keys: string[]): Promise<(string | null)[]>;
  set(key: string, value: string, ttlSec?: number): Promise<void>;
  setIfAbsent(key: string, value: string): Promise<boolean>;
  del(key: string): Promise<void>;
  incr(key: string, ttlSec?: number): Promise<number>;
  zadd(key: string, score: number, member: string): Promise<void>;
  zrem(key: string, member: string): Promise<void>;
  /** All members, highest score first. */
  zrevAll(key: string): Promise<string[]>;
  lpush(key: string, value: string): Promise<void>;
  lrange(key: string): Promise<string[]>;
}

export class AdminStoreNotConfigured extends Error {
  constructor() {
    super("No database is connected. Connect Upstash for Redis in Vercel's Storage tab (the same one the public site uses).");
  }
}

function upstash(url: string, token: string): AdminKV {
  const r = new Redis({ url, token, automaticDeserialization: false });
  return {
    compareWrite: async (checks, writes) => {
      if (writes.some(w => w.score !== undefined && !Number.isFinite(w.score))) throw Error("Invalid index score.");
      const script = `
        local checks = cjson.decode(ARGV[1])
        for _, c in ipairs(checks) do
          if c.kind == 'get' then
            local v = redis.call('GET', c.key)
            if (v or cjson.null) ~= c.value then return 0 end
          else
            local cmd = c.kind == 'list' and 'LRANGE' or 'ZRANGE'
            local values = redis.call(cmd,c.key,0,-1)
            if c.kind == 'members' then table.sort(values) end
            if #values ~= #c.value then return 0 end
            for i,v in ipairs(values) do if v ~= c.value[i] then return 0 end end
          end
        end
        local writes = cjson.decode(ARGV[2])
        for _,w in ipairs(writes) do
          if w.kind == 'index' or w.kind == 'remove' or w.kind == 'push' then
            local t = redis.call('TYPE',w.key).ok
            local expected = w.kind == 'push' and 'list' or 'zset'
            if t ~= 'none' and t ~= expected then return 0 end
          end
        end
        for _,w in ipairs(writes) do
          if w.kind == 'set' then redis.call('SET',w.key,w.value)
          elseif w.kind == 'index' then redis.call('ZADD',w.key,w.score or 0,w.value)
          elseif w.kind == 'push' then redis.call('LPUSH',w.key,w.value)
          elseif w.kind == 'delete' then redis.call('DEL',w.key)
          else redis.call('ZREM',w.key,w.value) end
        end
        return 1`;
      return Number(await r.eval(script, [], [JSON.stringify(checks), JSON.stringify(writes)])) === 1;
    },
    get: async (k) => (await r.get<string>(k)) ?? null,
    mget: async (keys) => (keys.length ? await r.mget<(string | null)[]>(...keys) : []),
    set: async (k, v, ttl) => {
      if (ttl) await r.set(k, v, { ex: ttl });
      else await r.set(k, v);
    },
    setIfAbsent: async (k, v) => (await r.set(k, v, { nx: true })) !== null,
    del: async (k) => {
      await r.del(k);
    },
    incr: async (k, ttl) => {
      const n = await r.incr(k);
      if (ttl && n === 1) await r.expire(k, ttl);
      return n;
    },
    zadd: async (k, score, member) => {
      await r.zadd(k, { score, member });
    },
    zrem: async (k, member) => {
      await r.zrem(k, member);
    },
    zrevAll: async (k) => (await r.zrange<string[]>(k, 0, -1, { rev: true })) ?? [],
    lpush: async (k, v) => {
      await r.lpush(k, v);
    },
    lrange: async (k) => (await r.lrange<string>(k, 0, -1)) ?? [],
  };
}

function memory(): AdminKV {
  const kv = new Map<string, { v: string; exp?: number }>();
  const zsets = new Map<string, Map<string, number>>();
  const lists = new Map<string, string[]>();
  const live = (k: string) => {
    const e = kv.get(k);
    if (e?.exp && e.exp < Date.now()) kv.delete(k);
    return kv.get(k)?.v ?? null;
  };
  return {
    compareWrite: async (checks, writes) => {
      for (const check of checks) {
        const actual = check.kind === "get" ? live(check.key) : check.kind === "list"
          ? lists.get(check.key) ?? [] : [...(zsets.get(check.key)?.keys() ?? [])].sort();
        if (JSON.stringify(actual) !== JSON.stringify(check.value)) return false;
      }
      for (const w of writes) {
        if (w.kind === "set") kv.set(w.key, { v: w.value });
        else if (w.kind === "delete") { kv.delete(w.key); lists.delete(w.key); zsets.delete(w.key); }
        else if (w.kind === "push") {
          if (!lists.has(w.key)) lists.set(w.key, []);
          lists.get(w.key)!.unshift(w.value);
        }
        else if (w.kind === "remove") zsets.get(w.key)?.delete(w.value);
        else {
          if (!zsets.has(w.key)) zsets.set(w.key, new Map());
          zsets.get(w.key)!.set(w.value, w.score ?? 0);
        }
      }
      return true;
    },
    get: async (k) => live(k),
    mget: async (keys) => keys.map(live),
    set: async (k, v, ttl) => {
      kv.set(k, { v, exp: ttl ? Date.now() + ttl * 1000 : undefined });
    },
    setIfAbsent: async (k, v) => {
      if (live(k) !== null) return false;
      kv.set(k, { v });
      return true;
    },
    del: async (k) => {
      kv.delete(k);
      zsets.delete(k);
      lists.delete(k);
    },
    incr: async (k, ttl) => {
      const n = Number(live(k) ?? 0) + 1;
      const exp = kv.get(k)?.exp ?? (ttl ? Date.now() + ttl * 1000 : undefined);
      kv.set(k, { v: String(n), exp });
      return n;
    },
    zadd: async (k, score, member) => {
      if (!zsets.has(k)) zsets.set(k, new Map());
      zsets.get(k)!.set(member, score);
    },
    zrem: async (k, member) => {
      zsets.get(k)?.delete(member);
    },
    zrevAll: async (k) => [...(zsets.get(k) ?? new Map()).entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m),
    lpush: async (k, v) => {
      if (!lists.has(k)) lists.set(k, []);
      lists.get(k)!.unshift(v);
    },
    lrange: async (k) => [...(lists.get(k) ?? [])],
  };
}

/** Prefixes every key so admin data can share a database with the public site. */
function prefixed(kv: AdminKV, prefix: string): AdminKV {
  const p = (k: string) => prefix + k;
  return {
    compareWrite: (checks, writes) => kv.compareWrite(
      checks.map(c => ({ ...c, key: p(c.key) })), writes.map(w => ({ ...w, key: p(w.key) }))),
    get: (k) => kv.get(p(k)),
    mget: (keys) => kv.mget(keys.map(p)),
    set: (k, v, ttl) => kv.set(p(k), v, ttl),
    setIfAbsent: (k, v) => kv.setIfAbsent(p(k), v),
    del: (k) => kv.del(p(k)),
    incr: (k, ttl) => kv.incr(p(k), ttl),
    zadd: (k, score, member) => kv.zadd(p(k), score, member),
    zrem: (k, member) => kv.zrem(p(k), member),
    zrevAll: (k) => kv.zrevAll(p(k)),
    lpush: (k, v) => kv.lpush(p(k), v),
    lrange: (k) => kv.lrange(p(k)),
  };
}

export const ADMIN_PREFIX = "admin:";

let cached: AdminKV | null = null;

export function adminDb(): AdminKV {
  if (cached) return cached;
  const url =
    process.env.ADMIN_KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token =
    process.env.ADMIN_KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  let base: AdminKV;
  if (url && token) base = upstash(url, token);
  else if (process.env.ADMIN_STORE === "memory") {
    // One store per process, shared by every route bundle (Next may load this module more than once).
    const g = globalThis as { __adminMemoryStore?: AdminKV };
    base = g.__adminMemoryStore ??= memory();
  }
  else throw new AdminStoreNotConfigured();
  cached = prefixed(base, ADMIN_PREFIX);
  return cached;
}
