// シフト案の自動作成。希望休に沿って、ない人は、こちらで決める。
// 方針：
//  - 常勤：営業日は出勤（時間は、その人の1回の時間）。希望休（希）と有給は、希望どおり。
//          週休（休）は、決まった週ごとに1日。出勤人数がいちばん多い日（=休みが少ない日）に入れて、休みの偏りをならす。
//  - 非常勤：出勤を希望した日だけ出勤（時間は、その人の1回の時間。送迎のように選べる人は、希望の時間）。
// 希望の形（wishes）：職員id → { 日: "希" | "有" | "有8" | "出" | "出2" | "出4" }
import { businessDays, restWeeks, weekday, isBusinessDay } from "./calendar.js";

export function generate({ year, month, staff, wishes = {}, rules }) {
  const bd = businessDays(year, month, rules);
  const plan = {};
  const notes = [];
  const restLoad = Object.fromEntries(bd.map((d) => [d, 0])); // その日に、週休で休む人数

  for (const s of staff) plan[s.id] = {};

  // 1. 希望（希・有給・出勤希望）を先に入れる
  for (const s of staff) {
    const w = wishes[s.id] ?? {};
    for (const [dStr, raw] of Object.entries(w)) {
      const d = Number(dStr);
      const v = String(raw ?? "").trim();
      if (!v) continue;
      if (!isBusinessDay(year, month, d, rules)) { notes.push(`${s.symbol}：${d}日は営業日ではないため、希望を入れませんでした`); continue; }
      if (s.kind === "常") {
        if (v.startsWith("希")) plan[s.id][d] = "希";
        else if (v.startsWith("有")) plan[s.id][d] = v === "有" ? "有" : v;
      } else if (v.startsWith("出")) {
        const h = Number(v.slice(1)) || s.hours;
        plan[s.id][d] = Number(h).toFixed(1);
      }
    }
  }

  // 2. 常勤：希望のない営業日は、出勤
  const full = staff.filter((s) => s.kind === "常");
  for (const s of full) for (const d of bd) if (!plan[s.id][d]) plan[s.id][d] = Number(s.hours).toFixed(1);

  // 3. 常勤の週休：決まった週ごとに、休みの偏りがいちばん少ない日へ
  const rw = restWeeks(year, month, rules);
  full.forEach((s, i) => {
    for (const w of rw) {
      for (let k = 0; k < w.count; k++) {
        // すでに休み（希・有給・休）の日があっても、週休は別に1日入れる。希・有給の日は選ばない。
        const cands = w.days.filter((d) => plan[s.id][d] && !/^(希|有|休)/.test(plan[s.id][d]));
        if (!cands.length) { notes.push(`${s.symbol}：週休を入れられる日がありません（${w.days[0]}日の週）`); continue; }
        // 休みが少ない日 → 同点なら、職員ごとに少しずらす（全員が同じ曜日に集中しないように）
        cands.sort((a, b) => restLoad[a] - restLoad[b] || ((weekday(year, month, a) + i) % 7) - ((weekday(year, month, b) + i) % 7));
        const d = cands[0];
        plan[s.id][d] = "休";
        restLoad[d] += 1;
      }
    }
  });
  return { plan, notes };
}
