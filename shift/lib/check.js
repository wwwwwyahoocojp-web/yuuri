// 確認：希望休の回数、常勤の所定時間、1日の出勤人数、管理者のいる日。
import { businessDays, daysInMonth, scheduled } from "./calendar.js";
import { kindOf, hoursOf, effective, isAttending } from "./cells.js";

/** 実際の値（変更があれば変更）。 */
export function actual(month, staffId, d) {
  return effective(month.plan?.[staffId]?.[d], month.change?.[staffId]?.[d]);
}

/** 1人の合計時間：予定の合計 − 変更がある日の予定 + 変更の合計（=実際の値の合計）。 */
export function totalHours(month, staffId, y, m, rules) {
  let t = 0;
  for (let d = 1; d <= daysInMonth(y, m); d++) t += hoursOf(actual(month, staffId, d), rules);
  return Math.round(t * 100) / 100;
}

export function dailyCounts(month, staff, y, m) {
  const out = {};
  for (let d = 1; d <= daysInMonth(y, m); d++) out[d] = staff.filter((s) => isAttending(actual(month, s.id, d))).length;
  return out;
}

/** 管理者が数字で出勤している日は 1（原本の37行目と同じ。機能を兼ねる日も、出勤なら 1）。 */
export function managerFlags(month, staff, y, m) {
  const mgr = staff.filter((s) => s.role === "管理");
  const out = {};
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    out[d] = mgr.some((s) => isAttending(actual(month, s.id, d))) ? 1 : 0;
  }
  return out;
}

export function checkMonth(month, staff, y, m, rules) {
  const issues = [];
  const bd = businessDays(y, m, rules);
  const sched = scheduled(y, m, rules);

  for (const s of staff) {
    let wish = 0;
    for (let d = 1; d <= daysInMonth(y, m); d++) if (kindOf(actual(month, s.id, d)) === "wish") wish++;
    if (wish > rules.wishLimit) issues.push({ level: "warn", text: `${s.symbol}：希望休が${wish}回です（上限${rules.wishLimit}回）` });
    if (s.kind === "常") {
      const total = totalHours(month, s.id, y, m, rules);
      const diff = Math.round((total - sched.hours) * 100) / 100;
      if (diff !== 0) issues.push({ level: "info", text: `${s.symbol}：合計${total}時間（所定${sched.hours}時間、差${diff > 0 ? "+" : ""}${diff}）` });
    }
  }
  const counts = dailyCounts(month, staff, y, m);
  const low = bd.filter((d) => counts[d] < rules.minStaffPerDay);
  if (low.length) issues.push({ level: "warn", text: `出勤が${rules.minStaffPerDay}人に足りない日：${low.map((d) => `${d}日(${counts[d]}人)`).join("、")}` });
  const mf = managerFlags(month, staff, y, m);
  if (staff.some((s) => s.role === "管理")) {
    const none = bd.filter((d) => !mf[d]);
    if (none.length) issues.push({ level: "warn", text: `管理者が出勤していない日：${none.map((d) => `${d}日`).join("、")}` });
  }
  return issues;
}
