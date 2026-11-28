// 最初の設定。送ってもらった引き継ぎブック（書式・職員・例文ルール）と、勤務表の写真が元。
// ここにあるものは、すべて、画面の「ルール」から変えられる。変えた内容は、この端末の中にだけ保存される。

export const DEFAULT_RULES = {
  closedWeekdays: [0], // 定休日の曜日（0=日曜）
  holidays: [], // 祝日（赤い日付にするだけ。営業日として扱う）。"2026-11-03" の形
  holidaysOpen: true, // 祝日も営業
  extraClosed: [], // 臨時の休業日。"2026-12-30" の形
  weeklyRest: { perWeek: 1, minBusinessDays: 4 }, // 常勤の週休（日曜のほか）：月〜日の週ごとに1日。その週の営業日が4日以上の週だけ
  hoursPerDay: 8, // 常勤の1日の時間
  wishLimit: 3, // 希望休の上限（月）
  minStaffPerDay: 5, // 1日の出勤人数の基準（人員基準。足りない日を知らせる）
  countPaidLeaveHours: false, // 有給の時間を、合計に含めるか
  colors: {
    sunday: "#FFFF00", // 定休日の列
    rest: { bg: "#FFFF00", fg: "#FF0000" }, // 週休（休）
    wish: { bg: "", fg: "#FF0000" }, // 希望休（希）
    paid: { bg: "", fg: "#FF0000" }, // 有給
    side: { bg: "#F8CBAD", fg: "#000000" }, // 他の職種を兼ねる日
    normal: { bg: "", fg: "#000000" },
  },
  notes: [
    "【6.0（9:30〜16:00）休憩45分】【8.0（8:30〜17:30）】【入浴 5.0（10:00〜15:00）】",
    "【入浴 5.0（10:30〜15:30）】【送迎 2.0or4.0（AM or AM/PM）】【送迎 2.0or4.0（AM or AM/PM）】",
    "【送迎 2.0or4.0（AM or AM/PM）】【用務 4.5（8:30〜13:00）】",
    "色つきのマス＝ほかの職種で入る日（オレンジ：機能）　希＝希望休（赤字）　有給＝赤字",
  ],
};

// 職員（記号で扱う。名前は、画面で入れた場合だけ、この端末の中に保存される）
export const DEFAULT_STAFF = [
  { symbol: "A", role: "管理", kind: "常", hours: 8, time: "", side: { weekday: 5, role: "機能" }, note: "管理者／機能訓練指導員兼務（金曜は機能）" },
  { symbol: "B", role: "相談", kind: "常", hours: 8, time: "", note: "生活相談員／介護兼務" },
  { symbol: "C", role: "介護", kind: "常", hours: 8, time: "", note: "主任（介護／相談兼務）" },
  { symbol: "D", role: "介護", kind: "常", hours: 8, time: "", note: "主任（介護／相談兼務）" },
  { symbol: "E", role: "介護", kind: "常", hours: 8, time: "" },
  { symbol: "F", role: "看護", kind: "常", hours: 8, time: "" },
  { symbol: "G", role: "機能", kind: "常", hours: 8, time: "" },
  { symbol: "H", role: "看護", kind: "非", hours: 6, time: "9:30〜16:00 休憩45分", note: "写真では6.0。引き継ぎブックでは5.5（要確認）" },
  { symbol: "I", role: "看護", kind: "非", hours: 8, time: "8:30〜17:30" },
  { symbol: "K", role: "入浴", kind: "非", hours: 5, time: "10:00〜15:00" },
  { symbol: "L", role: "入浴", kind: "非", hours: 5, time: "10:30〜15:30" },
  { symbol: "M", role: "送迎", kind: "非", hours: 2, options: [2, 4], time: "AM or AM/PM" },
  { symbol: "N", role: "送迎", kind: "非", hours: 2, options: [2, 4], time: "AM or AM/PM" },
  { symbol: "O", role: "送迎", kind: "非", hours: 2, options: [2, 4], time: "AM or AM/PM" },
  { symbol: "J", role: "用務", kind: "非", hours: 4.5, time: "8:30〜13:00" },
  { symbol: "P", role: "送迎", kind: "非", hours: 2, options: [2, 4], time: "AM or AM/PM", note: "要確認：写真では16人目がいます。職種・時間を直してください" },
];

export const ROLES = ["管理", "相談", "介護", "看護", "機能", "入浴", "送迎", "用務"];
