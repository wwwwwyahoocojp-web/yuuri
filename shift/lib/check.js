// 確認：希望休の回数、常勤の所定時間、1日の出勤人数、管理者のいる日。
import { businessDays, daysInMonth, scheduled } from "./calendar.js";
import { kindOf, hoursOf, effective, isAttending } from "./cells.js";
import { coverage, shortage } from "./coverage.js";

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

/** その日の配置（看護・機能訓練・8時間勤務の人・キャラバンの運転者）。 */
export function dayCoverage(month, staff, d, rules) {
  return coverage(staff, (id) => actual(month, id, d), rules);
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
  if (rules.daily.minStaffPerDay > 0) {
    const low = bd.filter((d) => counts[d] < rules.daily.minStaffPerDay);
    if (low.length) issues.push({ level: "warn", text: `出勤が${rules.daily.minStaffPerDay}人に足りない日：${low.map((d) => `${d}日(${counts[d]}人)`).join("、")}` });
  }
  // 毎日の配置
  const lack = { nurse: [], functional: [], full: [], caravanAM: [], caravanPM: [], fullTarget: [] };
  for (const d of bd) {
    const sh = shortage(dayCoverage(month, staff, d, rules), rules);
    for (const k of Object.keys(lack)) if (sh[k] > 0) lack[k].push(`${d}日`);
  }
  const names = { nurse: `看護が${rules.daily.nurseMin}人に足りない日`, functional: `機能訓練指導員が${rules.daily.functionalMin}人に足りない日`, full: `8時間勤務の人が${rules.daily.fullTimeMin}人に足りない日`, caravanAM: `キャラバンの運転者（朝）が${rules.daily.caravanMin}人に足りない日`, caravanPM: `キャラバンの運転者（夕）が${rules.daily.caravanMin}人に足りない日` };
  for (const k of Object.keys(names)) if (lack[k].length) issues.push({ level: "warn", text: `${names[k]}：${lack[k].join("、")}` });
  if (lack.fullTarget.length && !lack.full.length) issues.push({ level: "info", text: `8時間勤務の人が目標${rules.daily.fullTimeTarget}人に届かない日：${lack.fullTarget.length}日` });
  // 連続勤務
  for (const s of staff.filter((x) => x.kind !== "応")) {
    let run = 0;
    let worst = 0;
    for (let d = 1; d <= daysInMonth(y, m); d++) { run = isAttending(actual(month, s.id, d)) ? run + 1 : 0; worst = Math.max(worst, run); }
    if (worst > rules.maxConsecutive) issues.push({ level: "warn", text: `${s.symbol}：${worst}日連続の勤務があります（上限${rules.maxConsecutive}日）` });
  }
  return issues;
}
