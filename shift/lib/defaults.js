// 最初の設定。送ってもらった引き継ぎブック（書式・職員・例文ルール）と、勤務表の写真が元。
// ここにあるものは、すべて、画面の「ルール」から変えられる。変えた内容は、この端末の中にだけ保存される。

export const DEFAULT_RULES = {
  closedWeekdays: [0], // 定休日の曜日（0=日曜）
  holidays: [], // 祝日（赤い日付にするだけ。営業日として扱う）。"2026-11-03" の形
  holidaysOpen: true, // 祝日も営業
  extraClosed: [], // 臨時の休業日。"2026-12-30" の形
  weeklyRest: { perWeek: 1, minBusinessDays: 4, wishCounts: true }, // 常勤の週休（日曜のほか）：月〜日の週ごとに1日。その週の営業日が4日以上の週だけ。wishCounts：その週に希望休（希）があれば、それを週休とする（実際の11月の表がそうなっている）
  hoursPerDay: 8, // 常勤の1日の時間（8時間勤務の人の基準にもなる）
  maxConsecutive: 5, // 最大の連続勤務日数
  wishLimit: 3, // 希望休の上限（月）。上限を超えても、希望は通し、確認に出す
  countPaidLeaveHours: false, // 有給の時間を、合計に含めるか
  // 毎日いないといけない人（人員基準とは別の、現場の決まり）
  daily: {
    nurseMin: 1, // 看護：毎日1人以上
    functionalMin: 1, // 機能訓練指導員：毎日1人以上（管理者も機能訓練として数える）
    fullTimeMin: 6, // 8時間勤務の人（常勤と8時間の看護パート）：最低6人
    fullTimeTarget: 7, // 同：目標7人
    caravanMin: 3, // キャラバンを運転できる人：朝も夕方も3人以上
    minStaffPerDay: 0, // 1日の出勤人数の基準（人員基準。0＝使わない。あとで足せる）
  },
  colors: {
    sunday: "#FFFF00", // 定休日の列
    rest: { bg: "#FFFF00", fg: "#FF0000" }, // 週休（休）
    wish: { bg: "", fg: "#FF0000" }, // 希望休（希）
    paid: { bg: "", fg: "#FF0000" }, // 有給
    side: { bg: "#F8CBAD", fg: "#000000" }, // 他の職種を兼ねる日
    normal: { bg: "", fg: "#000000" },
  },
  notes: [
    "【8 H（看護）：6.0（9:30〜16:00 休憩45分）】【9 I（看護）：8.0（8:30〜17:30）】【10 K（入浴）：5.0（10:00〜15:00）】",
    "【11 L（入浴）：5.0（10:30〜15:30）】【12 M（送迎）：2.0or4.0（AM or AM/PM）】【13 N（送迎）：2.0or4.0（AM or AM/PM）】",
    "【14 O（送迎）：2.0or4.0（AM or AM/PM）】【15 J（用務）：4.5（8:30〜13:00）】",
    "色つきのマス＝ほかの職種で入る日（オレンジ：機能）　希＝希望休（赤字）　有給＝赤字",
  ],
};

// 職員（記号で扱う。名前は、画面で入れた場合だけ、この端末の中に保存される）
//  abilities：できる仕事（看護・機能訓練・相談・介護・管理・入浴・送迎・用務）。毎日の配置の数え方に使う。
//  drive：運転できる車（キャラバン／バネット／空欄＝しない）。slot：送迎に出られる時間帯（朝夕／朝）。
export const DEFAULT_STAFF = [
  { symbol: "A", role: "管理", kind: "常", hours: 8, time: "", abilities: ["管理", "機能訓練"], drive: "キャラバン", side: { weekday: 5, role: "機能" }, note: "管理者／機能訓練指導員兼務（金曜は機能）" },
  { symbol: "B", role: "相談", kind: "常", hours: 8, time: "", abilities: ["相談", "介護"], drive: "キャラバン", note: "生活相談員／介護兼務" },
  { symbol: "C", role: "介護", kind: "常", hours: 8, time: "", abilities: ["介護", "相談"], drive: "キャラバン", note: "主任（介護／相談兼務）" },
  { symbol: "D", role: "介護", kind: "常", hours: 8, time: "", abilities: ["介護", "相談"], drive: "キャラバン", note: "主任（介護／相談兼務）" },
  { symbol: "E", role: "介護", kind: "常", hours: 8, time: "", abilities: ["介護"], drive: "バネット" },
  { symbol: "F", role: "看護", kind: "常", hours: 8, time: "", abilities: ["看護"], drive: "バネット" },
  { symbol: "G", role: "機能", kind: "常", hours: 8, time: "", abilities: ["機能訓練"], drive: "バネット" },
  { symbol: "H", role: "看護", kind: "非", hours: 6, time: "9:30〜16:00 休憩45分", abilities: ["看護"], drive: "", note: "実際の表では6.0。決まりの一覧では5.5（時間帯は要確認）" },
  { symbol: "I", role: "看護", kind: "非", hours: 8, time: "8:30〜17:30", abilities: ["看護"], drive: "バネット" },
  { symbol: "K", role: "入浴", kind: "非", hours: 5, time: "10:00〜15:00", abilities: ["入浴"], drive: "" },
  { symbol: "L", role: "入浴", kind: "非", hours: 5, time: "10:30〜15:30", abilities: ["入浴"], drive: "" },
  { symbol: "M", role: "送迎", kind: "非", hours: 2, options: [2, 4], time: "AM or AM/PM", abilities: ["送迎"], drive: "キャラバン" },
  { symbol: "N", role: "送迎", kind: "非", hours: 2, options: [2, 4], time: "AM or AM/PM", abilities: ["送迎"], drive: "キャラバン" },
  { symbol: "O", role: "送迎", kind: "非", hours: 2, options: [2, 4], time: "AM or AM/PM", abilities: ["送迎"], drive: "キャラバン" },
  { symbol: "J", role: "用務", kind: "非", hours: 4.5, time: "8:30〜13:00", abilities: ["用務"], drive: "" },
  { symbol: "ヘルプ", role: "応援", kind: "応", hours: 0, time: "", abilities: [], drive: "", note: "応援の行（手で入れる）" },
];

export const ROLES = ["管理", "相談", "介護", "看護", "機能", "入浴", "送迎", "用務", "応援"];
export const ABILITIES = ["管理", "相談", "介護", "看護", "機能訓練", "入浴", "送迎", "用務"];
