// 保存。この端末のブラウザの中（IndexedDB）にだけ置く。サーバーには何も送らない。
// 利用者は番号（U-050）だけ。記録は「U-050 × 2026-11」ごと。直す前の版は消さずに残す。
import { monthKey } from "./months.js";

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

export function idbAdapter(name = "monitoring") {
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

const rk = (uid, month) => `rec:${uid}:${month}`;
const stamp = () => new Date().toISOString();

export function createStore(a) {
  return {
    adapter: a,
    // 設定（事業所名・事業所番号・作成者名。この端末にだけ保存）
    async settings() { return (await a.get("settings")) ?? { officeName: "", officeNumber: "", staff: "" }; },
    async saveSettings(s) { await a.set("settings", s); },

    // 利用者（番号だけ）
    async users() { return (await a.get("users")) ?? []; },
    async addUsers(ids) {
      const cur = new Set(await this.users());
      ids.forEach((i) => cur.add(i));
      const list = [...cur].sort();
      await a.set("users", list);
      return list;
    },
    async removeUser(id) { await a.set("users", (await this.users()).filter((u) => u !== id)); },

    // 利用者ごとの疾患の選び（言い回しの辞書。個人情報ではない）
    async profiles() { return (await a.get("profiles")) ?? {}; },
    async setProfile(uid, name) { await a.set("profiles", { ...(await this.profiles()), [uid]: name }); },

    // 記録
    async getRecord(uid, month) { return (await a.get(rk(uid, month))) ?? null; },
    async saveRecord(uid, month, header, cells) {
      const key = rk(uid, month);
      const old = await a.get(key);
      const clean = Object.fromEntries(Object.entries(cells).filter(([, v]) => String(v).trim()));
      if (old && JSON.stringify(old.cells) === JSON.stringify(clean) && JSON.stringify(old.header) === JSON.stringify(header)) return old; // 変更なしなら版を増やさない
      if (old) await a.set(`ver:${uid}:${month}:${old.savedAt}`, old); // 直す前の版を残す
      const rec = { userId: uid, month, header, cells: Object.fromEntries(Object.entries(cells).filter(([, v]) => String(v).trim())), savedAt: stamp() };
      if (old && old.savedAt === rec.savedAt) rec.savedAt = new Date(Date.parse(rec.savedAt) + 1).toISOString();
      await a.set(key, rec);
      return rec;
    },
    async versions(uid, month) { return a.keys(`ver:${uid}:${month}:`); },
    async months(uid) {
      return (await a.keys(`rec:${uid}:`)).map((k) => k.split(":")[2]).filter((m) => monthKey(m) === m).sort().reverse();
    },
    async counts(month) {
      const out = {};
      for (const k of await a.keys("rec:")) {
        const [, uid, m] = k.split(":");
        if (m === month) out[uid] = Object.keys((await a.get(k)).cells).length;
      }
      return out;
    },
    async allMonths() {
      return [...new Set((await a.keys("rec:")).map((k) => k.split(":")[2]))].sort().reverse();
    },

    // バックアップ（ファイルに書き出す／読み込む）。端末が壊れても戻せるように。
    async exportAll() {
      const data = {};
      for (const k of await a.keys("")) data[k] = await a.get(k);
      return { app: "monitoring-pwa", version: 1, exportedAt: stamp(), data };
    },
    async importAll(obj) {
      if (!obj || obj.app !== "monitoring-pwa" || typeof obj.data !== "object") throw new Error("このアプリのバックアップではありません");
      let n = 0;
      for (const [k, v] of Object.entries(obj.data)) {
        if (!/^(settings|users|rec:|ver:)/.test(k)) continue;
        await a.set(k, v);
        n += 1;
      }
      return n;
    },
    async lastBackup() { return (await a.get("lastBackup")) ?? null; },
    async markBackup() { await a.set("lastBackup", stamp()); },
  };
}
