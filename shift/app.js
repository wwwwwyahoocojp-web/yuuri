// 勤務表（シフト）アプリ。ルール・職員・勤務表は、この端末のブラウザの中にだけ保存する（どこにも送らない）。
import { DEFAULT_RULES, DEFAULT_STAFF, ROLES, ABILITIES } from "./lib/defaults.js";
import { createStore, idbAdapter, memoryAdapter } from "./lib/store.js";
import { currentMonth, monthKey, monthLabel, shift } from "./lib/months.js";
import { daysInMonth, weekday, WEEKDAY_NAMES, isBusinessDay, isHoliday, scheduled } from "./lib/calendar.js";
import { kindOf, normalizeCell } from "./lib/cells.js";
import { generate } from "./lib/generate.js";
import { checkMonth, totalHours, dailyCounts, managerFlags, actual } from "./lib/check.js";

let store;
try { store = createStore(idbAdapter()); await store.rules(); } catch { store = createStore(memoryAdapter()); window.__memoryOnly = true; }

const clone = (x) => JSON.parse(JSON.stringify(x));
const $ = (s) => document.querySelector(s);
const main = $("#main");
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; });

function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k === "value") e.value = v;
    else if (k === "style") e.style.cssText = v;
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const show = (...nodes) => main.replaceChildren(...nodes.filter((n) => n != null && n !== false));
const go = (hash) => { location.hash = hash; };

// ---------- ルールと職員の読み込み ----------
let rules;
let staff;
async function loadSettings() {
  const saved = (await store.rules()) ?? {};
  rules = { ...clone(DEFAULT_RULES), ...saved };
  rules.colors = { ...clone(DEFAULT_RULES.colors), ...(saved.colors ?? {}) };
  rules.weeklyRest = { ...DEFAULT_RULES.weeklyRest, ...(saved.weeklyRest ?? {}) };
  rules.daily = { ...DEFAULT_RULES.daily, ...(saved.daily ?? {}) };
  let st = await store.staff();
  if (!st) { st = DEFAULT_STAFF.map((s, i) => ({ ...clone(s), id: `S${String(i + 1).padStart(2, "0")}` })); await store.saveStaff(st); }
  staff = st;
}
await loadSettings();

let key = currentMonth();
const ym = (k = key) => [Number(k.slice(0, 4)), Number(k.slice(5))];
const blankMonth = () => ({ plan: {}, change: {}, wishes: {} });
const getMonth = async (k) => ({ ...blankMonth(), ...((await store.getMonth(k)) ?? {}) });

// ---------- 色 ----------
function styleFor(s, d, v, y, m) {
  const c = rules.colors;
  const k = kindOf(v);
  if (!isBusinessDay(y, m, d, rules)) return { bg: c.sunday, fg: "#000" };
  if (k === "rest") return c.rest;
  if (k === "wish") return c.wish;
  if (k === "paid") return c.paid;
  if (k === "work" && s.side && s.side.weekday === weekday(y, m, d)) return c.side; // 他の職種を兼ねる日
  return c.normal;
}
const css = (st) => `${st.bg ? `background:${st.bg};` : ""}${st.fg ? `color:${st.fg};` : ""}`;

function nav() {
  const cur = location.hash.split("/")[1] || "";
  const link = (href, text, k) => h("a", { href, class: cur === k ? "on" : "" }, text);
  $("#top").replaceChildren(h("span", { class: "brand" }, "シフト"), link("#/", "勤務表", ""), link("#/wish", "希望の入力", "wish"), link("#/rules", "ルール・職員", "rules"), link("#/data", "保存・インストール", "data"));
}

// ---------- 勤務表 ----------
let saveTimer;
async function sheetView() {
  const [y, m] = ym();
  const month = await getMonth(key);
  const days = daysInMonth(y, m);
  const msg = h("div", { class: "saved", role: "status" });
  const issuesBox = h("div");
  const persist = () => { clearTimeout(saveTimer); saveTimer = setTimeout(async () => { await store.saveMonth(key, month); msg.textContent = "保存しました"; }, 400); };

  const sumCells = { count: {}, mgr: {}, tot: {} };
  const refresh = () => {
    const c = dailyCounts(month, staff, y, m);
    const mf = managerFlags(month, staff, y, m);
    for (let d = 1; d <= days; d++) {
      sumCells.count[d].textContent = String(c[d]);
      sumCells.count[d].style.color = isBusinessDay(y, m, d, rules) && rules.daily.minStaffPerDay > 0 && c[d] < rules.daily.minStaffPerDay ? "#c00" : "";
      sumCells.mgr[d].textContent = mf[d] ? "1" : "";
    }
    for (const s of staff) sumCells.tot[s.id].textContent = totalHours(month, s.id, y, m, rules).toFixed(1);
    const issues = checkMonth(month, staff, y, m, rules);
    issuesBox.replaceChildren(...(issues.length ? issues.map((i) => h("div", { class: `notice ${i.level === "warn" ? "" : "info"}` }, i.text)) : [h("div", { class: "notice info" }, "確認する点はありません。")]));
  };

  const cell = (s, d, row) => {
    const store_ = month[row];
    const v = store_[s.id]?.[d] ?? "";
    const td = h("td", { style: css(styleFor(s, d, v, y, m)) });
    const input = h("input", { value: v, "aria-label": `${s.symbol} ${d}日 ${row === "plan" ? "予定" : "変更"}`, onchange() {
      const nv = normalizeCell(input.value);
      input.value = nv;
      (month[row][s.id] ??= {})[d] = nv;
      if (!nv) delete month[row][s.id][d];
      td.style.cssText = css(styleFor(s, d, row === "plan" ? nv : month.plan[s.id]?.[d] ?? "", y, m));
      refresh(); persist();
    } });
    td.append(input);
    return td;
  };

  const head1 = h("tr", {}, h("th", { class: "lbl" }, `令和${y - 2018}年${m}月`), h("th", { class: "kind" }, ""),
    ...Array.from({ length: days }, (_, i) => h("th", { style: `${isHoliday(y, m, i + 1, rules) || weekday(y, m, i + 1) === 0 ? "color:#c00;" : ""}` }, String(i + 1))), h("th", {}, "時間"));
  const head2 = h("tr", {}, h("th", { class: "lbl" }, ""), h("th", {}, ""),
    ...Array.from({ length: days }, (_, i) => h("th", { style: weekday(y, m, i + 1) === 0 ? "color:#c00;" : "" }, WEEKDAY_NAMES[weekday(y, m, i + 1)])), h("th", {}, ""));
  const rows = [];
  for (const s of staff) {
    const tot = h("td", { class: "tot" }, "");
    sumCells.tot[s.id] = tot;
    const label = s.kind === "応" ? `応援　${s.name || s.symbol}` : `${s.role} ${s.kind}${staff.indexOf(s) + 1}　${s.name || s.symbol}`;
    rows.push(h("tr", {}, h("td", { class: "lbl", rowspan: 2, title: s.note ?? "" }, label), h("td", { class: "kind" }, "予定"), ...Array.from({ length: days }, (_, i) => cell(s, i + 1, "plan")), tot));
    rows.push(h("tr", {}, h("td", { class: "kind" }, "変更"), ...Array.from({ length: days }, (_, i) => cell(s, i + 1, "change")), h("td", { class: "tot" }, "")));
  }
  const sumRow = (label, store_) => h("tr", { class: "sumrow" }, h("td", { class: "lbl", colspan: 2 }, label), ...Array.from({ length: days }, (_, i) => (store_[i + 1] = h("td", {}, ""))), h("td", {}, ""));
  const table = h("table", { class: "sheet", style: `--sun:${rules.colors.sunday}` }, h("thead", {}, head1, head2), h("tbody", {}, ...rows, sumRow("出勤人数", sumCells.count), sumRow("管理者", sumCells.mgr)));
  const sched = scheduled(y, m, rules);

  show(
    h("div", { class: "row" },
      h("button", { onclick: () => { key = shift(key, -1); route(); } }, "◀"), h("h1", { style: "margin:0" }, monthLabel(key)), h("button", { onclick: () => { key = shift(key, 1); route(); } }, "▶"),
      h("button", { class: "pri", onclick: async () => {
        const has = Object.values(month.plan).some((r) => Object.keys(r).length);
        if (has && !confirm("いまの「予定」を、自動で作り直します。手で直した内容は、消えます（「変更」の段は残ります）。よろしいですか？")) return;
        const r = generate({ year: y, month: m, staff, wishes: month.wishes, rules });
        month.plan = r.plan;
        await store.saveMonth(key, month);
        msg.textContent = r.notes.length ? "作りました（注意：" + r.notes.join(" / ") + "）" : "作りました";
        route();
      } }, "自動で作る（希望に沿って）"),
      h("button", { onclick: () => go(`#/wish/${key}`) }, "希望を入れる"), h("button", { onclick: () => go(`#/print/${key}`) }, "紙の形で印刷")),
    h("p", { class: "mute" }, `営業日 ${sched.businessDays}日　常勤の週休 ${sched.restDays}日　常勤の所定 ${sched.days}日＝${sched.hours}時間（ルールは「ルール・職員」で変えられます）`),
    msg, h("div", { class: "scroll" }, table),
    h("p", { class: "mute legend" }, "記号：", h("span", { style: css(rules.colors.rest) }, "休"), h("span", { style: css(rules.colors.wish) }, "希"), h("span", { style: css(rules.colors.paid) }, "有"), h("span", { style: css(rules.colors.side) }, "8.0（兼務）"), "　数字＝その日の時間。「変更」に入れると、そちらが実際の勤務になります。"),
    h("h2", {}, "確認"), issuesBox,
  );
  refresh();
}

// ---------- 希望の入力 ----------
async function wishView() {
  const [y, m] = ym();
  const month = await getMonth(key);
  const days = daysInMonth(y, m);
  const msg = h("div", { class: "saved", role: "status" });
  const counts = {};
  const options = (s) => (s.kind === "常" ? ["", "希", "有"] : ["", ...(s.options?.length ? s.options : [s.hours]).map((o) => `出${o}`)]);
  const save = async () => { await store.saveMonth(key, month); msg.textContent = "保存しました"; };
  const rows = staff.filter((s) => s.kind !== "応").map((s) => {
    const cnt = h("td", { class: "tot" }, "");
    counts[s.id] = cnt;
    const upd = () => {
      const w = Object.values(month.wishes[s.id] ?? {});
      cnt.textContent = s.kind === "常" ? `希${w.filter((v) => v === "希").length}` : `出${w.filter((v) => String(v).startsWith("出")).length}`;
      cnt.style.color = s.kind === "常" && w.filter((v) => v === "希").length > rules.wishLimit ? "#c00" : "";
    };
    const tds = Array.from({ length: days }, (_, i) => {
      const d = i + 1;
      const open = isBusinessDay(y, m, d, rules);
      const td = h("td", { class: open ? "" : "sun", style: open ? "" : `background:${rules.colors.sunday}` }, month.wishes[s.id]?.[d] ?? "");
      if (open) td.addEventListener("click", () => {
        const opts = options(s);
        const cur = month.wishes[s.id]?.[d] ?? "";
        const next = opts[(opts.indexOf(cur) + 1) % opts.length];
        (month.wishes[s.id] ??= {})[d] = next;
        if (!next) delete month.wishes[s.id][d];
        td.textContent = next; td.style.color = next.startsWith("希") || next.startsWith("有") ? "#c00" : "#000";
        upd(); save();
      });
      if (open && /^(希|有)/.test(month.wishes[s.id]?.[d] ?? "")) td.style.color = "#c00";
      return td;
    });
    upd();
    return h("tr", {}, h("td", { class: "lbl", title: s.note ?? "" }, `${s.role} ${s.kind}　${s.name || s.symbol}`), ...tds, cnt);
  });
  const head = h("tr", {}, h("th", { class: "lbl" }, ""), ...Array.from({ length: days }, (_, i) => h("th", { style: weekday(y, m, i + 1) === 0 ? "color:#c00" : "" }, `${i + 1}${WEEKDAY_NAMES[weekday(y, m, i + 1)]}`)), h("th", {}, ""));
  show(
    h("div", { class: "row" }, h("button", { onclick: () => { key = shift(key, -1); route(); } }, "◀"), h("h1", { style: "margin:0" }, `${monthLabel(key)}の希望`), h("button", { onclick: () => { key = shift(key, 1); route(); } }, "▶"),
      h("button", { class: "pri", onclick: () => go(`#/`) }, "勤務表へ（ここで自動作成）")),
    h("p", { class: "mute" }, `マスを押すたびに切り替わります。常勤：なし → 希（希望休）→ 有（有給）。非常勤：なし → 出（出勤の希望。送迎のように時間を選べる人は、出2 → 出4）。希望休の上限は${rules.wishLimit}回です。`),
    msg, h("div", { class: "scroll" }, h("table", { class: "sheet req", style: `--sun:${rules.colors.sunday}` }, h("thead", {}, head), h("tbody", {}, ...rows))),
  );
}

// ---------- ルール・職員 ----------
async function rulesView() {
  const msg = h("div", { class: "saved", role: "status" });
  const saveAll = async () => { await store.saveRules(rules); await store.saveStaff(staff); msg.textContent = "保存しました（次に開く月から、すべてに反映されます）"; };
  const num = (label, get, set, step = 1) => { const i = h("input", { type: "number", step, value: get(), style: "width:6em", onchange() { set(Number(i.value)); saveAll(); } }); return h("div", {}, h("label", {}, label), i); };
  const chk = (label, get, set) => { const i = h("input", { type: "checkbox", onchange() { set(i.checked); saveAll(); } }); i.checked = get(); return h("label", { style: "font-weight:400" }, i, " " + label); };
  const lines = (label, get, set, hint) => { const t = h("textarea", { onchange() { set(t.value.split("\n").map((x) => x.trim()).filter(Boolean)); saveAll(); } }); t.value = get().join("\n"); return h("div", {}, h("label", {}, label), h("div", { class: "mute" }, hint), t); };

  const closed = h("div", { class: "row" }, ...WEEKDAY_NAMES.map((n, i) => chk(n, () => rules.closedWeekdays.includes(i), (v) => { rules.closedWeekdays = v ? [...new Set([...rules.closedWeekdays, i])] : rules.closedWeekdays.filter((x) => x !== i); })));
  const color = (label, get, set) => { const i = h("input", { type: "color", value: get() || "#ffffff", style: "width:3em", onchange() { set(i.value); saveAll(); } }); const clear = h("button", { onclick() { set(""); saveAll(); route(); } }, "なし"); return h("span", { style: "margin-right:10px" }, label, " ", i, clear); };
  const cr = rules.colors;
  const colors = h("div", {},
    h("div", {}, color("定休日の列", () => cr.sunday, (v) => { cr.sunday = v; })),
    h("div", {}, "休：", color("背景", () => cr.rest.bg, (v) => { cr.rest.bg = v; }), color("文字", () => cr.rest.fg, (v) => { cr.rest.fg = v; })),
    h("div", {}, "希：", color("背景", () => cr.wish.bg, (v) => { cr.wish.bg = v; }), color("文字", () => cr.wish.fg, (v) => { cr.wish.fg = v; })),
    h("div", {}, "有給：", color("背景", () => cr.paid.bg, (v) => { cr.paid.bg = v; }), color("文字", () => cr.paid.fg, (v) => { cr.paid.fg = v; })),
    h("div", {}, "兼務の日：", color("背景", () => cr.side.bg, (v) => { cr.side.bg = v; }), color("文字", () => cr.side.fg, (v) => { cr.side.fg = v; })));

  const staffRows = staff.map((s, i) => {
    const f = (k, type = "text", w) => { const el = h("input", { type, value: s[k] ?? "", style: w ? `width:${w}` : "", onchange() { s[k] = type === "number" ? Number(el.value) : el.value; saveAll(); } }); return el; };
    const role = h("select", { onchange() { s.role = role.value; saveAll(); } }, ROLES.map((r) => h("option", { value: r, selected: r === s.role }, r)));
    const kind = h("select", { onchange() { s.kind = kind.value; saveAll(); } }, ["常", "非", "応"].map((r) => h("option", { value: r, selected: r === s.kind }, r === "常" ? "常勤" : r === "非" ? "非常勤" : "応援")));
    const opt = h("input", { value: (s.options ?? []).join(","), placeholder: "例 2,4", style: "width:5em", onchange() { s.options = opt.value.split(/[,、\s]+/).map(Number).filter((n) => n > 0); saveAll(); } });
    const sideDay = h("select", { onchange() { s.side = sideDay.value === "" ? undefined : { weekday: Number(sideDay.value), role: s.side?.role || "機能" }; saveAll(); route(); } }, h("option", { value: "" }, "なし"), WEEKDAY_NAMES.map((n, k) => h("option", { value: k, selected: s.side?.weekday === k }, n)));
    const sideRole = h("input", { value: s.side?.role ?? "", style: "width:4em", placeholder: "職種", onchange() { if (s.side) { s.side.role = sideRole.value; saveAll(); } } });
    const drive = h("select", { onchange() { s.drive = drive.value; saveAll(); } }, ["", "キャラバン", "バネット"].map((r) => h("option", { value: r, selected: (s.drive ?? "") === r }, r || "しない")));
    const abil = h("input", { value: (s.abilities ?? []).join("、"), style: "width:9em", placeholder: ABILITIES.join("、"), onchange() { s.abilities = abil.value.split(/[、,\s]+/).filter(Boolean); saveAll(); } });
    const move = (dir) => async () => { const j = i + dir; if (j < 0 || j >= staff.length) return; [staff[i], staff[j]] = [staff[j], staff[i]]; await saveAll(); rulesView(); };
    return h("tr", {}, h("td", {}, String(i + 1)), h("td", {}, f("symbol", "text", "3.5em")), h("td", {}, role), h("td", {}, kind), h("td", {}, f("hours", "number", "4.5em")), h("td", {}, opt), h("td", {}, f("time", "text", "9em")),
      h("td", {}, f("name", "text", "7em")), h("td", {}, drive), h("td", {}, abil), h("td", {}, sideDay, " ", sideRole), h("td", {}, f("note", "text", "12em")),
      h("td", { style: "white-space:nowrap" }, h("button", { onclick: move(-1) }, "↑"), h("button", { onclick: move(1) }, "↓"),
        h("button", { class: "danger", onclick: async () => { if (confirm(`${s.symbol} を一覧から外します。これまでの勤務表の、その人の行は、表示されなくなります。よろしいですか？`)) { staff.splice(i, 1); await saveAll(); rulesView(); } } }, "外す")));
  });

  show(
    h("h1", {}, "ルール・職員（画面で変えられます）"),
    h("p", { class: "mute" }, "最初に入っているのは、送ってもらった引き継ぎブックのルールです。変えた内容は、この端末の中にだけ保存されます。"), msg,
    h("div", { class: "card" }, h("h2", {}, "営業日"),
      h("label", {}, "定休日の曜日"), closed,
      chk("祝日も営業する", () => rules.holidaysOpen, (v) => { rules.holidaysOpen = v; }),
      lines("祝日（赤い日付にします）", () => rules.holidays, (v) => { rules.holidays = v; }, "1行に1日。例：2026-11-03"),
      lines("臨時の休業日", () => rules.extraClosed, (v) => { rules.extraClosed = v; }, "1行に1日。例：2026-12-30")),
    h("div", { class: "card" }, h("h2", {}, "常勤の勤務"),
      h("div", { class: "row" }, num("1日の時間", () => rules.hoursPerDay, (v) => { rules.hoursPerDay = v; }, 0.5),
        num("週休（日曜のほか）週あたり", () => rules.weeklyRest.perWeek, (v) => { rules.weeklyRest.perWeek = v; }),
        num("週休を入れる週：営業日が何日以上", () => rules.weeklyRest.minBusinessDays, (v) => { rules.weeklyRest.minBusinessDays = v; })),
      h("p", { class: "mute" }, "週は、月曜から日曜です。月の頭や終わりの半端な週は、営業日が上の日数に足りなければ、週休を入れません（写真の合計時間と合うように、初期値は4日です）。"),
      chk("その週に希望休（希）があれば、それを週休にする（実際の11月の表の数え方）", () => rules.weeklyRest.wishCounts, (v) => { rules.weeklyRest.wishCounts = v; }),
      chk("有給の時間を、合計に含める", () => rules.countPaidLeaveHours, (v) => { rules.countPaidLeaveHours = v; })),
    h("div", { class: "card" }, h("h2", {}, "毎日の配置（現場の決まり）"),
      h("div", { class: "row" },
        num("看護：毎日（人以上）", () => rules.daily.nurseMin, (v) => { rules.daily.nurseMin = v; }),
        num("機能訓練指導員：毎日（人以上）", () => rules.daily.functionalMin, (v) => { rules.daily.functionalMin = v; }),
        num("8時間勤務の人：最低（人）", () => rules.daily.fullTimeMin, (v) => { rules.daily.fullTimeMin = v; }),
        num("8時間勤務の人：目標（人）", () => rules.daily.fullTimeTarget, (v) => { rules.daily.fullTimeTarget = v; }),
        num("キャラバンの運転者：朝・夕とも（人以上）", () => rules.daily.caravanMin, (v) => { rules.daily.caravanMin = v; })),
      h("p", { class: "mute" }, "「できる仕事」に「看護」「機能訓練」が入っている人を、数えます。管理者（A）は、機能訓練としても数えます。8時間勤務の人は、1日の時間が常勤の時間（上の「1日の時間」）以上の人です。")),
    h("div", { class: "card" }, h("h2", {}, "確認の基準"),
      h("div", { class: "row" }, num("希望休の上限（回／月）", () => rules.wishLimit, (v) => { rules.wishLimit = v; }), num("最大の連続勤務日数", () => rules.maxConsecutive, (v) => { rules.maxConsecutive = v; }),
        num("1日の出勤人数の基準（人。0＝使わない）", () => rules.daily.minStaffPerDay, (v) => { rules.daily.minStaffPerDay = v; })),
      h("p", { class: "mute" }, "希望休は、上限を超えていても、希望どおりに入れます（確認に出します）。人員基準（相談員・介護職員の人数）は、いまは使いません。あとで足せます。")),
    h("div", { class: "card" }, h("h2", {}, "色"), colors),
    h("div", { class: "card" }, lines("印刷の下の注記", () => rules.notes, (v) => { rules.notes = v; }, "1行に1つ。印刷の勤務表の下に、そのまま出ます。")),
    h("div", { class: "card", style: "overflow-x:auto" }, h("h2", {}, "職員"),
      h("p", { class: "mute" }, "記号（A、B…）で扱います。名前は、入れた場合だけ、この端末の中に保存され、画面と印刷に出ます。送迎のように時間を選べる人は「選べる時間」に 2,4 と入れます。"),
      h("table", { class: "stafftbl" }, h("thead", {}, h("tr", {}, ["No", "記号", "職種", "常/非", "1回の時間", "選べる時間", "時間帯", "名前", "運転できる車", "できる仕事", "兼務する曜日・職種", "メモ", ""].map((t) => h("th", {}, t)))), h("tbody", {}, ...staffRows)),
      h("button", { onclick: async () => { staff.push({ id: `S${Date.now().toString(36)}`, symbol: "?", role: "介護", kind: "非", hours: 4, time: "", abilities: [], drive: "" }); await saveAll(); rulesView(); } }, "職員を足す")),
    h("button", { class: "danger", onclick: async () => { if (!confirm("ルールと職員を、最初の設定に戻します。勤務表のデータは消えません。よろしいですか？")) return; await store.saveRules(null); await store.saveStaff(null); await loadSettings(); rulesView(); } }, "最初の設定に戻す"),
  );
}

// ---------- 印刷（原本の形） ----------
async function printView() {
  const [y, m] = ym();
  const month = await getMonth(key);
  const days = daysInMonth(y, m);
  const el = (tag, a, ...k) => h(tag, a, ...k);
  const dayCols = Array.from({ length: 31 }, (_, i) => i + 1);
  const widths = [4, 3, 8, 4, ...dayCols.map(() => 2.6), 5];
  const total = widths.reduce((a, b) => a + b, 0);
  const tr = (...tds) => el("tr", {}, ...tds);
  const head1 = tr(el("td", { class: "ttl", colspan: 4 }, `令和${y - 2018}年${m}月`), ...dayCols.map((d) => el("td", { style: d <= days && (isHoliday(y, m, d, rules) || weekday(y, m, d) === 0) ? "color:#c00" : "" }, d <= days ? String(d) : "")), el("td", {}, "時間"));
  const head2 = tr(el("td", { colspan: 4, class: "ttl" }, "勤務表"), ...dayCols.map((d) => el("td", { style: d <= days && weekday(y, m, d) === 0 ? "color:#c00" : "" }, d <= days ? WEEKDAY_NAMES[weekday(y, m, d)] : "")), el("td", {}, ""));
  const body = [];
  staff.forEach((s, idx) => {
    for (const [row, label] of [["plan", "予定"], ["change", "変更"]]) {
      const cells = dayCols.map((d) => {
        if (d > days) return el("td", { style: "background:#ddd" }, "");
        const v = month[row][s.id]?.[d] ?? "";
        const st = styleFor(s, d, row === "plan" ? v : month.plan[s.id]?.[d] ?? "", y, m);
        const shown = v || (row === "plan" && s.kind === "非" && isBusinessDay(y, m, d, rules) ? "-" : "");
        return el("td", { style: css(st) }, shown);
      });
      const first = row === "plan";
      body.push(tr(...(first ? [el("td", { rowspan: 2 }, s.kind === "応" ? "応援" : `${s.role}${s.kind}`), el("td", { rowspan: 2 }, s.kind === "応" ? "" : String(idx + 1)), el("td", { rowspan: 2, style: "font-size:6.5pt" }, s.name || s.symbol)] : []), el("td", {}, label), ...cells, el("td", {}, first ? totalHours(month, s.id, y, m, rules).toFixed(1) : "")));
    }
  });
  const counts = dailyCounts(month, staff, y, m);
  const mf = managerFlags(month, staff, y, m);
  const sums = [
    tr(el("td", { colspan: 4 }, "合計"), ...dayCols.map((d) => el("td", {}, d <= days ? String(counts[d]) : "")), el("td", {}, "")),
    tr(el("td", { colspan: 4 }, "管理者"), ...dayCols.map((d) => el("td", {}, d <= days && mf[d] ? "1" : "")), el("td", {}, "")),
  ];
  const notes = rules.notes.map((t) => tr(el("td", { colspan: widths.length, class: "note" }, t)));
  const table = el("table", { class: "paper" }, el("colgroup", {}, ...widths.map((w) => el("col", { style: `width:${(w / total) * 100}%` }))), el("tbody", {}, head1, head2, ...body, ...sums, ...notes));
  $("#print-area").replaceChildren(table.cloneNode(true));
  show(
    h("h1", {}, `印刷　${monthLabel(key)}`),
    h("div", { class: "row" }, h("button", { class: "pri", onclick: () => window.print() }, "印刷する"), h("button", { onclick: () => go("#/") }, "勤務表に戻る")),
    h("p", { class: "mute" }, "用紙は A4・横、倍率は「100%（実際のサイズ）」にしてください。原本と同じく、「更新日」の欄は空欄です。"),
    h("div", { class: "scroll", style: "padding:8px" }, table),
  );
}

// ---------- 保存・インストール ----------
async function dataView() {
  const st = h("div", { class: "saved", role: "status" });
  const file = h("input", { type: "file", accept: "application/json,.json", style: "display:none", onchange: async () => {
    try { const n = await store.importAll(JSON.parse(await file.files[0].text())); await loadSettings(); st.textContent = `${n}件を読み込みました`; } catch (e) { st.textContent = `読み込めません：${e.message}`; }
  } });
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const last = await store.lastBackup();
  show(
    h("h1", {}, "保存・インストール"),
    h("div", { class: "card" }, h("strong", {}, "バックアップ"),
      h("p", { class: "mute" }, "データは、この端末のブラウザの中だけにあります。端末の故障や、ブラウザのデータ削除に備えて、ときどき保存してください。" + (last ? `（前回：${last.slice(0, 10)}）` : "（まだ取っていません）")),
      h("div", { class: "row" },
        h("button", { class: "pri", onclick: async () => {
          const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(await store.exportAll())], { type: "application/json" })), download: `shift-backup-${new Date().toISOString().slice(0, 10)}.json` });
          document.body.append(a); a.click(); a.remove(); await store.markBackup(); st.textContent = "保存しました（ダウンロードフォルダ）";
        } }, "バックアップを保存"), h("button", { onclick: () => file.click() }, "バックアップから戻す"), file), st,
      h("p", { class: "mute" }, "バックアップには、職員の記号・名前（入れた場合）、勤務表が入ります。置き場所に注意してください。")),
    h("div", { class: "card" }, h("strong", {}, "アプリとして入れる"),
      installed ? h("p", {}, "すでにアプリとして開いています。")
        : deferredInstall ? h("button", { class: "pri", onclick: async () => { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; dataView(); } }, "このパソコン／端末にインストール")
        : h("p", { class: "mute" }, "ブラウザのアドレス欄の右にある「インストール」（またはメニューの「アプリをインストール」）を押すと、アプリとして使えます。iPhoneは、Safariの共有ボタン →「ホーム画面に追加」です。"),
      h("button", { onclick: async () => { const ok = navigator.storage?.persist ? await navigator.storage.persist() : false; st.textContent = ok ? "データを消えにくく設定しました" : "この環境では設定できませんでした（バックアップを取ってください）"; } }, "データを消えにくくする")),
  );
}

// ---------- ルーター ----------
async function route() {
  nav();
  document.title = "勤務表（シフト）";
  const [, page, a] = location.hash.split("/");
  if (monthKey(a)) key = monthKey(a);
  try {
    if (page === "wish") return await wishView();
    if (page === "rules") return await rulesView();
    if (page === "print") return await printView();
    if (page === "data") return await dataView();
    return await sheetView();
  } catch (e) {
    show(h("div", { class: "notice bad" }, `エラーが起きました：${e.message}`), h("button", { onclick: () => go("#/") }, "最初へ"));
    console.error(e);
  }
}
addEventListener("hashchange", route);
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
await route();
window.__ready = true;
