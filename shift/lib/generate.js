// シフト案の自動作成。希望に沿って、ない人は、こちらで決める。
//  1. 希望（希望休・有給・パートの出勤希望）を、そのまま入れる。
//  2. 常勤は、営業日に出勤。週休（日曜のほか）は、決まった週ごとに1日。
//  3. 週休の日を、毎日の配置（看護・機能訓練・8時間勤務の人・キャラバンの運転者）が足りるように、入れ替えて探す。
// 希望の形（wishes）：職員id → { 日: "希" | "有" | "有8" | "出" | "出2" | "出4" }
import { businessDays, restWeeks, isBusinessDay } from "./calendar.js";
import { coverage, shortage } from "./coverage.js";

const W = { nurse: 1000, functional: 1000, full: 500, caravanAM: 800, caravanPM: 800, staff: 300, fullTarget: 5 };

function rng(seed) { // 同じ入力なら、同じ結果になる乱数
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function generate({ year, month, staff, wishes = {}, rules }) {
  const bd = businessDays(year, month, rules);
  const people = staff.filter((s) => s.kind !== "応");
  const plan = {};
  const notes = [];
  for (const s of staff) plan[s.id] = {};

  // 1. 希望
  for (const s of people) {
    for (const [dStr, raw] of Object.entries(wishes[s.id] ?? {})) {
      const d = Number(dStr);
      const v = String(raw ?? "").trim();
      if (!v) continue;
      if (!isBusinessDay(year, month, d, rules)) { notes.push(`${s.symbol}：${d}日は営業日ではないため、希望を入れませんでした`); continue; }
      if (s.kind === "常") {
        if (v.startsWith("希")) plan[s.id][d] = "希";
        else if (v.startsWith("有")) plan[s.id][d] = v;
      } else if (v.startsWith("出")) plan[s.id][d] = Number(Number(v.slice(1)) || s.hours).toFixed(1);
    }
  }

  // 2. 常勤は営業日に出勤
  const full = people.filter((s) => s.kind === "常");
  for (const s of full) for (const d of bd) if (!plan[s.id][d]) plan[s.id][d] = Number(s.hours).toFixed(1);

  // 3. 週休の置き場所（職員 × 週）
  const slots = [];
  for (const s of full) {
    for (const w of restWeeks(year, month, rules)) {
      // その週に希望休（希）があれば、それが週休（実際の11月の表と同じ）。足りない分だけ、休を入れる
      const have = rules.weeklyRest.wishCounts ? w.days.filter((d) => plan[s.id][d] === "希").length : 0;
      for (let k = have; k < w.count; k++) slots.push({ s, days: w.days, day: null });
    }
  }
  const isWork = (s, d) => /^\d/.test(plan[s.id][d] ?? "");
  const hoursStr = (s) => Number(s.hours).toFixed(1);
  const dayCost = (d) => {
    const sh = shortage(coverage(people, (id) => plan[id][d], rules), rules);
    return Object.entries(sh).reduce((a, [k, v]) => a + W[k] * v, 0);
  };
  const place = (slot, d) => {
    if (slot.day != null) plan[slot.s.id][slot.day] = hoursStr(slot.s);
    slot.day = d;
    if (d != null) plan[slot.s.id][d] = "休";
  };
  const total = () => { let c = 0; for (const d of bd) c += dayCost(d); const load = {}; for (const sl of slots) if (sl.day != null) load[sl.day] = (load[sl.day] ?? 0) + 1; return c + 0.01 * Object.values(load).reduce((a, n) => a + n * n, 0); };
  const cands = (slot) => slot.days.filter((d) => slot.day === d || isWork(slot.s, d));
  const descend = () => {
    for (let sweep = 0; sweep < 40; sweep++) {
      let improved = false;
      for (const slot of slots) {
        let best = total();
        const keep = slot.day;
        for (const d of cands(slot)) {
          if (d === keep) continue;
          place(slot, d);
          const c = total();
          if (c < best - 1e-9) { best = c; improved = true; } else place(slot, keep);
          if (slot.day !== keep) break;
        }
      }
      if (!improved) break;
    }
  };

  // 初期配置：職員ごとに少しずらして、休みの偏りを小さく
  slots.forEach((slot, i) => { const c = cands(slot); place(slot, c.length ? c[(i * 7) % c.length] : null); if (!c.length) notes.push(`${slot.s.symbol}：週休を入れられる日がありません（${slot.days[0]}日の週）`); });
  descend();
  let bestCost = total();
  let bestDays = slots.map((s) => s.day);
  const rand = rng(year * 100 + month);
  for (let r = 0; r < 6; r++) {
    for (const slot of slots) { const c = cands(slot); if (c.length) place(slot, c[Math.floor(rand() * c.length)]); }
    descend();
    const c = total();
    if (c < bestCost - 1e-9) { bestCost = c; bestDays = slots.map((s) => s.day); }
  }
  slots.forEach((slot, i) => { if (slot.day !== bestDays[i]) place(slot, bestDays[i]); });
  return { plan, notes };
}
