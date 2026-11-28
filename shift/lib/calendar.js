// 暦の計算。営業日（定休日・臨時休業日を除く）と、常勤の週休・所定時間。

const pad = (n) => String(n).padStart(2, "0");
export const dateKey = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const daysInMonth = (y, m) => new Date(y, m, 0).getDate();
export const weekday = (y, m, d) => new Date(y, m - 1, d).getDay(); // 0=日
export const WEEKDAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"];

export function isHoliday(y, m, d, rules) {
  return rules.holidays.includes(dateKey(y, m, d));
}

/** 営業日か。定休日の曜日・臨時休業日は営業しない。祝日は、「祝日も営業」の設定に従う。 */
export function isBusinessDay(y, m, d, rules) {
  if (rules.closedWeekdays.includes(weekday(y, m, d))) return false;
  const k = dateKey(y, m, d);
  if (rules.extraClosed.includes(k)) return false;
  if (!rules.holidaysOpen && rules.holidays.includes(k)) return false;
  return true;
}

export function businessDays(y, m, rules) {
  const out = [];
  for (let d = 1; d <= daysInMonth(y, m); d++) if (isBusinessDay(y, m, d, rules)) out.push(d);
  return out;
}

/** 月〜日の週ごとに、その月に入る日付をまとめる。 */
export function weeks(y, m) {
  const out = [];
  let cur = [];
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    cur.push(d);
    if (weekday(y, m, d) === 0) { out.push(cur); cur = []; } // 日曜で週が終わる
  }
  if (cur.length) out.push(cur);
  return out;
}

/** 常勤の週休（日曜のほか）が、いつの週にあるか：その週の営業日が minBusinessDays 日以上ある週。[{days:[営業日…]}] */
export function restWeeks(y, m, rules) {
  const { perWeek, minBusinessDays } = rules.weeklyRest;
  if (!perWeek) return [];
  return weeks(y, m)
    .map((w) => w.filter((d) => isBusinessDay(y, m, d, rules)))
    .filter((bd) => bd.length >= minBusinessDays)
    .map((days) => ({ days, count: perWeek }));
}

/** 常勤の、その月の所定の日数・時間。 */
export function scheduled(y, m, rules) {
  const bd = businessDays(y, m, rules).length;
  const rests = restWeeks(y, m, rules).reduce((a, w) => a + w.count, 0);
  const days = bd - rests;
  return { businessDays: bd, restDays: rests, days, hours: days * rules.hoursPerDay };
}
