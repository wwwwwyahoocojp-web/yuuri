// 勤務表のマスの値：数字（時間）／休／希／有・有8／仮／空。

const NUM = /^\d+(?:\.\d+)?$/;

export function kindOf(v) {
  const s = String(v ?? "").trim();
  if (!s || s === "-") return "blank";
  if (NUM.test(s)) return "work";
  if (s.startsWith("休")) return "rest";
  if (s.startsWith("希")) return "wish";
  if (s.startsWith("有")) return "paid";
  if (s.startsWith("仮")) return "tentative";
  return "other";
}

/** 入力をそろえる：「8」→「8.0」「有給」→「有」。 */
export function normalizeCell(v) {
  const s = String(v ?? "").normalize("NFKC").trim();
  if (NUM.test(s)) return Number(s).toFixed(1);
  if (s === "有給") return "有";
  if (/^有\d/.test(s)) return "有" + Number(s.slice(1)).toFixed(1).replace(/\.0$/, "");
  return s;
}

/** 合計に入る時間。有給は、設定に従う。 */
export function hoursOf(v, rules) {
  const s = String(v ?? "").trim();
  if (NUM.test(s)) return Number(s);
  if (rules.countPaidLeaveHours && /^有\d/.test(s)) return Number(s.slice(1));
  return 0;
}

/** 予定と変更：変更が入っていれば、変更が実際の勤務。 */
export function effective(planV, changeV) {
  return String(changeV ?? "").trim() ? changeV : planV;
}

export const isAttending = (v) => kindOf(v) === "work";
