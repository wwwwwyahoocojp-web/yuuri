// 保存。この端末のブラウザの中（IndexedDB）にだけ置く。サーバーには何も送らない。
// ルール・職員・月ごとの勤務表を保存する。直す前の版は消さずに残す。

export function memoryAdapter() {
  const m = new Map();
  return {
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : undefined; },
    async set(k, v) { m.set(k, structuredClone(v)); },
    async del(k) { m.delete(k); },
    async keys(prefix) { return [...m.keys()].filter((k) => k.startsWith(prefix)).sort(); },
    async clear() { m.clear(); },
  };
}

export function idbAdapter(name = "shift") {
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  let dbp;
  const run = async (mode, fn) => {
    const db = await (dbp ??= open());
    return new Promise((res, rej) => {
      const tx = db.transaction("kv", mode);
      const out = fn(tx.objectStore("kv"));
      tx.oncomplete = () => res(out.result);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
  };
  return {
    get: (k) => run("readonly", (s) => s.get(k)),
    set: (k, v) => run("readwrite", (s) => s.put(v, k)),
    del: (k) => run("readwrite", (s) => s.delete(k)),
    keys: async (prefix) => (await run("readonly", (s) => s.getAllKeys())).filter((k) => k.startsWith(prefix)).sort(),
    clear: () => run("readwrite", (s) => s.clear()),
  };
}

const stamp = () => new Date().toISOString();

export function createStore(a) {
  return {
    adapter: a,
    async rules() { return (await a.get("rules")) ?? null; },
    async saveRules(r) { await a.set("rules", r); },
    async staff() { return (await a.get("staff")) ?? null; },
    async saveStaff(s) { await a.set("staff", s); },

    // 月ごとの勤務表：{plan:{職員id:{日:値}}, change:{…}, wishes:{職員id:{日:値}}, savedAt}
    async getMonth(key) { return (await a.get(`month:${key}`)) ?? null; },
    async saveMonth(key, data) {
      const old = await a.get(`month:${key}`);
      if (old && JSON.stringify({ ...old, savedAt: 0 }) === JSON.stringify({ ...data, savedAt: 0 })) return old; // 変更なしなら版を増やさない
      if (old) await a.set(`ver:${key}:${old.savedAt}`, old); // 直す前の版を残す
      const rec = { ...data, savedAt: stamp() };
      if (old && old.savedAt === rec.savedAt) rec.savedAt = new Date(Date.parse(rec.savedAt) + 1).toISOString();
      await a.set(`month:${key}`, rec);
      return rec;
    },
    async versions(key) { return a.keys(`ver:${key}:`); },
    async months() { return (await a.keys("month:")).map((k) => k.slice(6)).sort().reverse(); },

    async exportAll() {
      const data = {};
      for (const k of await a.keys("")) data[k] = await a.get(k);
      return { app: "shift-pwa", version: 1, exportedAt: stamp(), data };
    },
    async importAll(obj) {
      if (!obj || obj.app !== "shift-pwa" || typeof obj.data !== "object") throw new Error("このアプリのバックアップではありません");
      let n = 0;
      for (const [k, v] of Object.entries(obj.data)) {
        if (!/^(rules|staff|month:|ver:)/.test(k)) continue;
        await a.set(k, v);
        n += 1;
      }
      return n;
    },
    async lastBackup() { return (await a.get("lastBackup")) ?? null; },
    async markBackup() { await a.set("lastBackup", stamp()); },
  };
}
