// 月の扱い。月は「2026-11」の形（月のキー）で持ち、「2026年11月度」「2026/11」などの入力は、同じキーにそろえる。
const MONTH = /(\d{4})\D{0,3}(\d{1,2})/;

export function monthKey(text) {
  const m = MONTH.exec(String(text ?? "").normalize("NFKC"));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return mo >= 1 && mo <= 12 && y >= 2000 && y <= 2100 ? `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}` : null;
}

export function monthLabel(key) {
  const k = monthKey(key);
  return k ? `${Number(k.slice(0, 4))}年${Number(k.slice(5))}月度` : key;
}

export function currentMonth(now = new Date()) {
  return `${String(now.getFullYear()).padStart(4, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** n か月ずらす（負なら前）。 */
export function shift(key, n) {
  const t = Number(key.slice(0, 4)) * 12 + (Number(key.slice(5)) - 1) + n;
  return `${String(Math.floor(t / 12)).padStart(4, "0")}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** a から b まで（含む）の月のキー。 */
export function monthsBetween(a, b) {
  const out = [];
  let k = a;
  while (k <= b && out.length < 600) {
    out.push(k);
    k = shift(k, 1);
  }
  return out;
}

export function todayLabel(now = new Date()) {
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
}
