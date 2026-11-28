// 1日の配置の数え方：看護・機能訓練・8時間勤務の人・キャラバンを運転できる人（朝・夕）。
import { kindOf } from "./cells.js";

/** その日の出勤の、朝・夕の時間帯。常勤などは、朝も夕も。送迎のパートは、4時間以上なら朝夕、それ未満は朝だけ。 */
export function slotsFor(s, v) {
  if (s.role === "送迎" && s.kind === "非") return { am: true, pm: Number(v) >= 4 };
  return { am: true, pm: true };
}

/** val(職員id) = その日のマスの値。 */
export function coverage(staff, val, rules) {
  const cv = { nurse: 0, functional: 0, full: 0, caravanAM: 0, caravanPM: 0, total: 0 };
  for (const s of staff) {
    const v = val(s.id);
    if (kindOf(v) !== "work") continue;
    cv.total += 1;
    const ab = s.abilities ?? [];
    if (ab.includes("看護")) cv.nurse += 1;
    if (ab.includes("機能訓練")) cv.functional += 1;
    if (Number(v) >= rules.hoursPerDay) cv.full += 1;
    if (s.drive === "キャラバン") {
      const sl = slotsFor(s, v);
      if (sl.am) cv.caravanAM += 1;
      if (sl.pm) cv.caravanPM += 1;
    }
  }
  return cv;
}

/** 守れていない度合い（自動作成で、小さくする）。 */
export function shortage(cv, rules) {
  const d = rules.daily;
  const lack = (need, have) => Math.max(0, (need ?? 0) - have);
  return {
    nurse: lack(d.nurseMin, cv.nurse),
    functional: lack(d.functionalMin, cv.functional),
    full: lack(d.fullTimeMin, cv.full),
    fullTarget: lack(d.fullTimeTarget, cv.full),
    caravanAM: lack(d.caravanMin, cv.caravanAM),
    caravanPM: lack(d.caravanMin, cv.caravanPM),
    staff: lack(d.minStaffPerDay, cv.total),
  };
}
