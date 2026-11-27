// モニタリング入力（ブラウザだけで動く版）。記録はこの端末のブラウザの中にだけ保存し、どこにも送らない。
import { FORM } from "./lib/data.js";
import { createStore, idbAdapter, memoryAdapter } from "./lib/store.js";
import { splitByNumber, numberToId } from "./lib/dictation.js";
import { UNSORTED } from "./lib/rules.js";
import { makeConfig, buildItems, itemsToCells, mergeCells, withDefaults, cellKey } from "./lib/records.js";
import { monthKey, monthLabel, currentMonth, shift, todayLabel } from "./lib/months.js";
import { paper } from "./lib/printform.js";

let store;
try { store = createStore(idbAdapter()); await store.users(); } catch { store = createStore(memoryAdapter()); window.__memoryOnly = true; }

// 初回だけ、1番〜162番を登録する（番号だけ。人数は「利用者」で増やせる）
if (!(await store.adapter.get("seeded"))) {
  await store.addUsers(Array.from({ length: 162 }, (_, i) => numberToId(i + 1)));
  await store.adapter.set("seeded", true);
}

const $ = (s) => document.querySelector(s);
const main = $("#main");
let month = currentMonth();
let todoOnly = false;
let pending = null; // 分けた結果（確認画面で使う）
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; if (location.hash.startsWith("#/settings")) route(); });

function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k === "value") e.value = v;
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const show = (...nodes) => main.replaceChildren(...nodes.filter((n) => n != null && n !== false));
const go = (hash) => { location.hash = hash; };
const idLabel = (uid) => `${Number(uid.slice(2))}番`;

function nav() {
  const cur = location.hash.split("/")[1] || "";
  const link = (href, text, key) => h("a", { href, class: cur === key ? "on" : "" }, text);
  $("#top").replaceChildren(h("span", { class: "brand" }, "モニタリング"), link("#/", "入力", ""), link(`#/browse/${month}`, "記録を見る", "browse"), link("#/users", "利用者", "users"), link("#/settings", "設定", "settings"));
}

// ---------- ホーム ----------
async function home() {
  const users = await store.users();
  const counts = await store.counts(month);
  const ta = h("textarea", { id: "speech", placeholder: "例）50番、身体機能、歩行は安定しています。評価、一部達成。バイタル、体温36.5、血圧120の80、脈拍72。備考、…\n続けて「51番、…」と何人分でも入力できます。", "aria-label": "入力欄" });
  const msg = h("div", { class: "mute" });
  const mic = micButton(ta, msg);
  const settings = await store.settings();
  const days = await backupAge();
  show(
    h("h1", {}, "モニタリング入力"),
    !settings.officeName ? h("div", { class: "notice" }, "先に「設定」で事業所名と事業所番号を入れてください（紙の題名に印刷されます。1回だけ）。") : null,
    days ? h("div", { class: "notice" }, days) : null,
    window.__memoryOnly ? h("div", { class: "notice bad" }, "この環境では保存できません（プライベートモード等）。普通のウィンドウで開いてください。") : null,
    h("div", { class: "card" },
      h("div", { class: "row" },
        h("button", { onclick: () => { month = shift(month, -1); route(); }, "aria-label": "前の月" }, "◀"),
        h("strong", {}, monthLabel(month)),
        h("button", { onclick: () => { month = shift(month, 1); route(); }, "aria-label": "次の月" }, "▶"),
        h("span", { class: "mute" }, users.length ? `入力済み ${Object.keys(counts).length} / ${users.length}人` : "")),
      users.length
        ? h("div", {},
          h("div", { class: "row", style: "margin:8px 0" },
            h("input", { id: "jump", placeholder: "番号で探す（例：57）", inputmode: "numeric", style: "max-width:12em", onkeydown: (e) => { if (e.key === "Enter") jump(e.target.value); } }),
            h("button", { onclick: () => jump($("#jump").value) }, "開く"),
            h("button", { onclick: () => { todoOnly = !todoOnly; route(); } }, todoOnly ? "全員を表示" : "未入力だけ表示")),
          h("div", { class: "grid" }, users.filter((u) => !(todoOnly && counts[u])).map((u) => h("a", { class: "tile" + (counts[u] ? " done" : ""), href: `#/person/${u}/${month}` }, String(Number(u.slice(2))), h("small", {}, counts[u] ? "入力済み" : "未入力")))))
        : h("p", { class: "mute" }, "まだ利用者がいません。「利用者」で番号を登録してください。")),
    h("div", { class: "card" },
      h("label", { for: "speech" }, "話した内容"), ta,
      h("div", { class: "row", style: "margin-top:8px" }, mic,
        h("button", { class: "pri", onclick: () => split(ta.value) }, "人ごとに分ける"),
        h("button", { onclick: () => { ta.value = ""; } }, "消す")),
      msg,
      h("p", { class: "mute" }, "氏名・電話・住所などは入れないでください（番号だけ）。入れた場合は[氏名]などに置き換わります。"),
      users.length ? h("div", { class: "row" }, h("button", { onclick: () => go(`#/print/all/${month}`) }, `${monthLabel(month)}の入力済みをまとめて印刷`)) : null),
  );
}

function jump(text) {
  const n = Number(String(text).normalize("NFKC").trim());
  if (Number.isInteger(n) && n > 0) go(`#/person/${numberToId(n)}/${month}`);
}

function micButton(ta, msg) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return h("span", { class: "mute" }, "音声入力：キーボードのマイクボタンを使ってください");
  let rec = null;
  const btn = h("button", { onclick() {
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = "ja-JP"; rec.continuous = true; rec.interimResults = false;
    rec.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) ta.value += (ta.value && !ta.value.endsWith("\n") ? "" : "") + e.results[i][0].transcript; };
    rec.onerror = (e) => { msg.textContent = `マイクが使えませんでした（${e.error}）。キーボードのマイクをお試しください。`; };
    rec.onend = () => { rec = null; btn.textContent = "🎤 話す"; btn.classList.remove("pri"); };
    rec.start(); btn.textContent = "■ 止める"; btn.classList.add("pri"); msg.textContent = "聞いています。「50番、…」の形で話してください。";
  } }, "🎤 話す");
  return btn;
}

async function split(text) {
  const users = new Set(await store.users());
  const r = splitByNumber(text, users);
  pending = { notes: r.notes, segs: r.segments.map((s) => ({ ...s, ...(s.userId ? buildItems(makeConfig(), s.text) : { items: [], notes: [] }), save: !!s.userId })) };
  go("#/check");
}

// ---------- 確認 ----------
async function check() {
  if (!pending) return go("#/");
  const users = await store.users();
  const out = [h("h1", {}, "分けた結果の確認"), h("p", { class: "mute" }, "番号と、分け先が合っているか確認してください。違う所は直せます。チェックを外した行は保存されません。")];
  pending.notes.forEach((n) => out.push(h("div", { class: "notice" }, n)));
  if (!pending.segs.length) out.push(h("div", { class: "notice bad" }, "番号が見つかりませんでした。「50番、」で始めてください。"), h("button", { onclick: () => go("#/") }, "戻る"));
  pending.segs.forEach((seg, si) => {
    const card = h("div", { class: "card" });
    const sel = h("select", { onchange() {
      seg.userId = sel.value || null; seg.save = !!seg.userId;
      if (seg.userId) Object.assign(seg, buildItems(makeConfig(), seg.text));
      check();
    }, "aria-label": "利用者番号" }, h("option", { value: "" }, "（番号を選んでください）"), users.map((u) => h("option", { value: u, selected: u === seg.userId }, idLabel(u))));
    card.append(h("div", { class: "row" }, h("strong", {}, `${seg.number}番`), "→", sel,
      !seg.userId ? h("button", { onclick: async () => { await store.addUsers([numberToId(seg.number)]); seg.userId = numberToId(seg.number); seg.save = true; Object.assign(seg, buildItems(makeConfig(), seg.text)); check(); } }, `${seg.number}番を登録する`) : null));
    seg.warnings.filter((w) => !(seg.userId && w.startsWith("登録にない"))).forEach((w) => card.append(h("div", { class: "notice" }, w)));
    (seg.notes ?? []).forEach((n) => card.append(h("div", { class: "notice" }, n)));
    if (seg.userId) {
      seg.items.forEach((it) => card.append(itemRow(it)));
      if (!seg.items.length) card.append(h("p", { class: "mute" }, "仕分けできた内容がありません。"));
      card.append(h("details", {}, h("summary", { class: "mute" }, "話した内容（元）"), h("p", {}, seg.text)));
    }
    out.push(card);
  });
  if (pending.segs.length) out.push(h("div", { class: "row" }, h("button", { class: "pri", onclick: saveAll }, "保存する"), h("button", { onclick: () => { pending = null; go("#/"); } }, "やめる")), h("div", { id: "msg", class: "saved" }));
  show(...out);
}

function itemRow(it) {
  const tSel = h("select", { onchange() {
    it.target = tSel.value; const cols = FORM.targets[it.target] ?? [];
    if (!cols.includes(it.column)) it.column = cols[0] ?? "内容";
    if (it.target !== UNSORTED) { it.approved = true; it.issues = it.issues.filter((i) => !i.startsWith("仕分け先")); }
    rerender();
  } }, [UNSORTED, ...FORM.order].map((t) => h("option", { value: t, selected: t === it.target }, t)));
  const cols = it.target === UNSORTED ? [] : FORM.targets[it.target];
  const cSel = h("select", { onchange() { it.column = cSel.value; } }, cols.map((c) => h("option", { value: c, selected: c === it.column }, c)));
  const text = h("input", { value: it.text, onchange() { it.text = text.value.trim(); } });
  const ok = h("input", { type: "checkbox", checked: it.approved, "aria-label": "保存する", onchange() { it.approved = ok.checked; } });
  ok.checked = it.approved;
  const rerender = () => check();
  return h("div", { class: "item" }, ok, h("div", { class: "fields" }, h("div", { class: "sel" }, tSel, cols.length ? cSel : null), text, ...it.issues.map((i) => h("div", { class: "issue" }, "⚠ " + i))));
}

async function saveAll() {
  const settings = await store.settings();
  const header = { 報告日: todayLabel(), 作成者名: settings.staff || "" };
  let saved = 0; const problems = [];
  for (const seg of pending.segs) {
    if (!seg.userId || !seg.save) continue;
    const bad = seg.items.find((i) => i.approved && i.target === UNSORTED);
    if (bad) { problems.push(`${seg.number}番：仕分け先が決まっていない行があります`); continue; }
    const cur = await store.getRecord(seg.userId, month);
    const cells = withDefaults(mergeCells(cur?.cells ?? {}, itemsToCells(seg.items)));
    await store.saveRecord(seg.userId, month, { ...(cur?.header ?? {}), ...header }, cells);
    saved += 1;
  }
  if (problems.length) { $("#msg").textContent = problems.join(" / "); $("#msg").className = "issue"; return; }
  pending = null;
  go(`#/saved/${saved}`);
}

// ---------- 記録（直接編集） ----------
async function record(uid, mk) {
  const rec = await store.getRecord(uid, mk);
  const settings = await store.settings();
  const header = { 報告日: todayLabel(), 作成者名: settings.staff || "", ...(rec?.header ?? {}) };
  const cells = withDefaults(rec?.cells ?? {});
  const status = h("div", { class: "saved", role: "status" });
  const fields = {};
  const persist = async () => {
    const next = {};
    for (const [k, el] of Object.entries(fields)) next[k] = el.dataset.chip ? el.dataset.value : el.value;
    await store.saveRecord(uid, mk, header, next);
    status.textContent = "保存しました";
  };
  const body = [];
  for (const t of FORM.order) {
    const box = h("div", { class: "card" }, h("strong", {}, t));
    for (const col of FORM.targets[t]) {
      const k = cellKey(t, col);
      if (col === "評価") {
        const wrap = h("div", { class: "chips", style: "margin-top:6px" });
        const holder = h("input", { type: "hidden" });
        holder.dataset.chip = "1"; holder.dataset.value = cells[k] ?? "";
        fields[k] = holder;
        FORM.vocab["評価"].forEach((v) => {
          const b = h("button", { class: "chip" + (cells[k] === v ? " on" : ""), "data-v": v, "aria-pressed": String(cells[k] === v), onclick() {
            holder.dataset.value = v; wrap.querySelectorAll(".chip").forEach((x) => { const on = x.dataset.v === v; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); }); persist();
          } }, v);
          wrap.append(b);
        });
        box.append(h("div", { class: "mute", style: "margin-top:6px" }, "評価"), wrap, holder);
      } else if (t === "バイタル") {
        const i = h("input", { value: cells[k] ?? "", inputmode: col === "血圧" ? "text" : "decimal", placeholder: col === "体温" ? "36.5" : col === "血圧" ? "120/80" : "72", onchange: persist });
        fields[k] = i; box.append(h("label", {}, col), i);
      } else {
        const a = h("textarea", { onchange: persist }); a.value = cells[k] ?? ""; fields[k] = a;
        box.append(a);
      }
    }
    body.push(box);
  }
  const hdr = (label, key) => { const i = h("input", { value: header[key] ?? "", onchange() { header[key] = i.value; persist(); } }); return h("div", {}, h("label", {}, label), i); };
  const prev = shift(mk, -1);
  show(
    h("h1", {}, `${idLabel(uid)}　${monthLabel(mk)}`),
    h("div", { class: "row" },
      h("button", { onclick: () => go(`#/rec/${uid}/${shift(mk, -1)}`) }, "◀ 前の月"),
      h("button", { onclick: () => go(`#/rec/${uid}/${shift(mk, 1)}`) }, "次の月 ▶"),
      h("button", { onclick: () => go(`#/person/${uid}/${mk}`) }, "ひと目で見る"),
      h("button", { onclick: () => go(`#/history/${uid}`) }, "これまでの記録"),
      h("button", { class: "pri", onclick: async () => { await persist(); go(`#/print/${uid}/${mk}`); } }, "紙の形で印刷")),
    !rec ? h("div", { class: "notice" }, "この月はまだ記録がありません（評価の初期値は「一部達成」です。入力すると保存されます）。") : null,
    h("div", { class: "card" }, h("div", { class: "row" }, hdr("報告日", "報告日"), hdr("作成者名", "作成者名"))),
    ...body, status,
    h("p", { class: "mute" }, `前の月（${monthLabel(prev)}）を見ながら入力するときは「◀ 前の月」を押してください。`),
  );
}

// ---------- 1人の情報をひと目で ----------
const chipEl = (v) => (v ? h("span", { class: "chip on", "data-v": v, style: "padding:2px 10px;font-size:.85rem" }, v) : h("span", { class: "mute" }, "―"));

async function person(uid, mk) {
  const users = await store.users();
  const i = users.indexOf(uid);
  const rec = await store.getRecord(uid, mk);
  const cells = withDefaults(rec?.cells ?? {});
  const blocks = rec ? FORM.order.map((t) => h("div", { class: "card" }, h("strong", {}, t),
    ...FORM.targets[t].map((col) => {
      const v = cells[cellKey(t, col)];
      if (!v) return null;
      return h("div", {}, h("span", { class: "mute" }, col + "　"), col === "評価" ? chipEl(v) : h("span", {}, ...v.split("\n").flatMap((l, k) => (k ? [h("br"), l] : [l]))));
    }))) : [h("div", { class: "card" }, h("span", { class: "mute" }, `${monthLabel(mk)}は、まだ入力されていません。`))];
  const have = new Set(await store.months(uid));
  const strip = [];
  for (let k = mk, n = 0; n < 6; k = shift(k, -1), n++) {
    const r = have.has(k) ? await store.getRecord(uid, k) : null;
    const c = r ? withDefaults(r.cells) : {};
    strip.push(h("div", { class: "row", style: "border-top:1px solid var(--line);padding:6px 0" },
      h("a", { href: `#/person/${uid}/${k}` }, h("strong", {}, monthLabel(k))),
      r ? FORM.historyChips.map(([lab, key]) => h("span", { class: "mute" }, lab + " ", chipEl(c[key]))) : h("span", { class: "mute" }, "未入力")));
  }
  const jumpBox = h("input", { placeholder: "番号で探す", inputmode: "numeric", style: "max-width:9em", onkeydown: (e) => { if (e.key === "Enter") { const n = Number(e.target.value.normalize("NFKC")); if (n > 0) go(`#/person/${numberToId(n)}/${mk}`); } } });
  show(
    h("h1", {}, `${idLabel(uid)}　${monthLabel(mk)}`),
    h("div", { class: "row" },
      i > 0 ? h("a", { href: `#/person/${users[i - 1]}/${mk}` }, `◀ ${idLabel(users[i - 1])}`) : null,
      i >= 0 && i + 1 < users.length ? h("a", { href: `#/person/${users[i + 1]}/${mk}` }, `${idLabel(users[i + 1])} ▶`) : null,
      h("a", { href: "#/" }, "一覧へ"), jumpBox),
    h("div", { class: "row", style: "margin:8px 0" },
      h("a", { href: `#/person/${uid}/${shift(mk, -1)}` }, `◀ ${monthLabel(shift(mk, -1))}`), h("strong", {}, monthLabel(mk)),
      h("a", { href: `#/person/${uid}/${shift(mk, 1)}` }, `${monthLabel(shift(mk, 1))} ▶`)),
    ...blocks,
    h("div", { class: "row" },
      h("button", { class: "pri", onclick: () => go(`#/rec/${uid}/${mk}`) }, rec ? "直す・追加で入力" : "入力する"),
      h("button", { onclick: () => go(`#/print/${uid}/${mk}`) }, "紙の形で印刷"),
      h("button", { onclick: () => go(`#/history/${uid}`) }, "全期間の履歴")),
    h("div", { class: "card" }, h("strong", {}, "最近6か月の流れ"), ...strip),
  );
}

let browseOnly = "";
async function browse(mk) {
  const users = await store.users();
  const counts = await store.counts(mk);
  const rows = [];
  for (const u of users) {
    const rec = counts[u] ? await store.getRecord(u, mk) : null;
    if ((browseOnly === "done" && !rec) || (browseOnly === "todo" && rec)) continue;
    const c = rec ? withDefaults(rec.cells) : {};
    rows.push(h("tr", {}, h("td", {}, h("strong", {}, idLabel(u))),
      rec ? FORM.historyChips.map(([, key]) => h("td", {}, chipEl(c[key]))) : h("td", { colspan: FORM.historyChips.length, class: "mute" }, "未入力"),
      h("td", {}, h("a", { href: `#/person/${u}/${mk}` }, "見る"))));
  }
  const f = (label, v) => h("button", { class: browseOnly === v ? "pri" : "", onclick: () => { browseOnly = v; route(); } }, label);
  show(
    h("h1", {}, `記録を見る（${monthLabel(mk)}）`),
    h("div", { class: "card" }, h("div", { class: "row" },
      h("a", { href: `#/browse/${shift(mk, -1)}` }, "◀ 前の月"), h("strong", {}, `${monthLabel(mk)}　${Object.keys(counts).length} / ${users.length}人入力済み`),
      h("a", { href: `#/browse/${shift(mk, 1)}` }, "次の月 ▶")),
      h("div", { class: "row", style: "margin-top:8px" }, f("全員", ""), f("入力済みだけ", "done"), f("未入力だけ", "todo"),
        h("button", { onclick: () => go(`#/print/all/${mk}`) }, "入力済みをまとめて印刷"))),
    h("div", { class: "card", style: "overflow-x:auto" }, h("table", { class: "hist" },
      h("thead", {}, h("tr", {}, h("th", {}, "番号"), ...FORM.historyChips.map(([n]) => h("th", {}, n)), h("th", {}, ""))), h("tbody", {}, ...rows))),
  );
}

// ---------- 履歴 ----------
async function history(uid) {
  const months = await store.months(uid);
  const rows = [];
  for (const m of months) rows.push([m, await store.getRecord(uid, m)]);
  const cell = (rec, key) => { const v = rec.cells[key] ?? ""; return h("td", { class: "", style: v ? `background:#${FORM.chipColors[v] ?? "fff"};color:#000` : "" }, v || "–"); };
  const gaps = [];
  for (let i = 0; i + 1 < months.length; i++) { for (let k = shift(months[i + 1], 1); k < months[i]; k = shift(k, 1)) gaps.push(k); }
  show(
    h("h1", {}, `${idLabel(uid)}　これまでの記録`),
    gaps.length ? h("div", { class: "notice" }, `記録がない月：${gaps.map(monthLabel).join("、")}`) : null,
    months.length
      ? h("div", { class: "card", style: "overflow-x:auto" }, h("table", { class: "hist" }, h("thead", {}, h("tr", {}, h("th", {}, "月"), ...FORM.historyChips.map(([n]) => h("th", {}, n)))),
        h("tbody", {}, rows.map(([m, rec]) => h("tr", {}, h("td", {}, h("a", { href: `#/rec/${uid}/${m}` }, monthLabel(m))), ...FORM.historyChips.map(([, key]) => cell(rec, key)))))))
      : h("p", { class: "mute" }, "まだ記録がありません。"),
    h("button", { onclick: () => go(`#/rec/${uid}/${currentMonth()}`) }, "今月の記録を開く"),
  );
}

// ---------- 印刷 ----------
async function printView(which, mk) {
  const settings = await store.settings();
  const uids = which === "all" ? Object.keys(await store.counts(mk)).sort() : [which];
  const sheets = [];
  for (const uid of uids) {
    const rec = await store.getRecord(uid, mk);
    const cells = withDefaults(rec?.cells ?? {});
    sheets.push(h("div", { class: "sheet" }, paper({ office: settings, userId: uid, month: mk, header: { 報告日: todayLabel(), 作成者名: settings.staff || "", ...(rec?.header ?? {}) }, cells })));
  }
  $("#print-area").replaceChildren(...sheets.map((s) => s.cloneNode(true)));
  show(
    h("h1", {}, `印刷　${which === "all" ? monthLabel(mk) + "（入力済みすべて）" : idLabel(which) + " " + monthLabel(mk)}`),
    h("div", { class: "row" }, h("button", { class: "pri", onclick: () => window.print() }, "印刷する"),
      h("button", { onclick: () => history_back(which, mk) }, "戻る")),
    !settings.officeName ? h("div", { class: "notice" }, "事業所名が未設定です。「設定」で入れると題名に印刷されます。") : null,
    uids.length ? h("div", { class: "preview" }, ...sheets) : h("p", { class: "mute" }, "この月に入力済みの記録がありません。"),
    h("p", { class: "mute" }, "印刷の設定で、用紙は A4・横、倍率は「100%（実際のサイズ）」にしてください。"),
  );
}
const history_back = (which, mk) => go(which === "all" ? "#/" : `#/rec/${which}/${mk}`);

// ---------- 利用者 ----------
function parseNumbers(text) {
  const ids = new Set();
  for (const part of text.normalize("NFKC").split(/[,\s、，]+/).filter(Boolean)) {
    const m = /^(\d{1,3})(?:[-〜~ー](\d{1,3}))?$/.exec(part);
    if (!m) return { error: `読めません: ${part}` };
    const a = Number(m[1]); const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b < a || b > 999 || b - a > 300) return { error: `範囲がおかしいです: ${part}` };
    for (let n = a; n <= b; n++) ids.add(numberToId(n));
  }
  return { ids: [...ids] };
}

async function usersView() {
  const users = await store.users();
  const last = users.length ? Number(users[users.length - 1].slice(2)) : 0;
  const upto = h("input", { value: String(last || 162), inputmode: "numeric", "aria-label": "最大の番号" });
  const input = h("input", { placeholder: "例）200-210 　または　1,2,3", inputmode: "numeric" });
  const msg = h("div", { class: "saved", role: "status" });
  const fail = (t) => { msg.textContent = t; msg.className = "issue"; };
  show(
    h("h1", {}, "利用者（番号だけ登録）"),
    h("div", { class: "card" }, h("strong", {}, `いま ${users.length}人`),
      h("p", { class: "mute" }, "1番から、指定した番号までを登録します（人数を増やすときに使います。すでにある利用者・記録は消えません）。"),
      h("label", {}, "最大の番号"), upto,
      h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "pri", onclick: async () => {
        const n = Number(upto.value.normalize("NFKC"));
        if (!Number.isInteger(n) || n < 1 || n > 999) return fail("1〜999で入力してください");
        await store.addUsers(Array.from({ length: n }, (_, i) => numberToId(i + 1))); usersView();
      } }, "この人数にする"))),
    h("div", { class: "card" }, h("label", {}, "番号を指定して追加"), input,
      h("div", { class: "row", style: "margin-top:8px" }, h("button", { onclick: async () => {
        const r = parseNumbers(input.value);
        if (r.error) return fail(r.error);
        await store.addUsers(r.ids); usersView();
      } }, "追加する")), msg,
      h("p", { class: "mute" }, "氏名・生年月日・連絡先は登録しません（この画面にも入力欄がありません）。")),
    h("details", { class: "card" }, h("summary", {}, "一覧から外す"),
      h("p", { class: "mute" }, "外しても、記録は消えません。"),
      h("div", { class: "grid" }, users.map((u) => h("button", { class: "danger", onclick: async () => { if (confirm(`${idLabel(u)}を一覧から外します。記録は残ります。よろしいですか？`)) { await store.removeUser(u); usersView(); } } }, idLabel(u))))),
  );
}

// ---------- 設定・バックアップ ----------
async function backupAge() {
  const last = await store.lastBackup();
  const users = await store.users();
  if (!users.length) return null;
  if (!last) return "まだバックアップを取っていません。「設定」から保存してください（端末が壊れても戻せます）。";
  const days = Math.floor((Date.now() - Date.parse(last)) / 86400000);
  return days >= 7 ? `前回のバックアップから${days}日たっています。「設定」から保存してください。` : null;
}

async function settingsView() {
  const s = await store.settings();
  const f = (label, key, ph = "") => { const i = h("input", { value: s[key] ?? "", placeholder: ph, onchange: async () => { s[key] = i.value.trim(); await store.saveSettings(s); st.textContent = "保存しました"; } }); return h("div", {}, h("label", {}, label), i); };
  const st = h("div", { class: "saved", role: "status" });
  const file = h("input", { type: "file", accept: "application/json,.json", style: "display:none", onchange: async () => {
    try { const n = await store.importAll(JSON.parse(await file.files[0].text())); st.textContent = `${n}件を読み込みました`; } catch (e) { st.textContent = `読み込めません：${e.message}`; st.className = "issue"; }
  } });
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  show(
    h("h1", {}, "設定"),
    h("div", { class: "card" }, f("事業所名（紙の題名に印刷）", "officeName", "例）デイサービス〇〇"), f("事業所番号（紙の題名に印刷）", "officeNumber", "10桁"), f("作成者名（生活相談員など）", "staff"), st,
      h("p", { class: "mute" }, "ここに入れた内容は、この端末の中にだけ保存されます。")),
    h("div", { class: "card" }, h("strong", {}, "バックアップ"),
      h("p", { class: "mute" }, "記録はこの端末の中だけにあります。端末の故障や、ブラウザのデータ削除に備えて、ときどき保存してください。"),
      h("div", { class: "row" },
        h("button", { class: "pri", onclick: async () => {
          const obj = await store.exportAll();
          const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: "application/json" })), download: `monitoring-backup-${new Date().toISOString().slice(0, 10)}.json` });
          document.body.append(a); a.click(); a.remove(); await store.markBackup(); st.textContent = "保存しました（ダウンロードフォルダ）";
        } }, "バックアップを保存"),
        h("button", { onclick: () => file.click() }, "バックアップから戻す"), file),
      h("p", { class: "mute" }, "バックアップには利用者番号と記録が入ります。置き場所に注意してください。")),
    h("div", { class: "card" }, h("strong", {}, "アプリとして入れる"),
      installed ? h("p", {}, "すでにアプリとして開いています。")
        : deferredInstall ? h("button", { class: "pri", onclick: async () => { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; settingsView(); } }, "このパソコン／端末にインストール")
        : h("p", { class: "mute" }, ios ? "Safariの共有ボタン →「ホーム画面に追加」で、アプリとして使えます。" : "ブラウザのアドレス欄の右にある「インストール」（またはメニューの「アプリをインストール」）を押すと、アプリとして使えます。"),
      h("button", { onclick: async () => { const ok = navigator.storage?.persist ? await navigator.storage.persist() : false; st.textContent = ok ? "データを消えにくく設定しました" : "この環境では設定できませんでした（バックアップを取ってください）"; } }, "データを消えにくくする")),
  );
}

// ---------- ルーター ----------
async function route() {
  nav();
  document.title = "モニタリング入力";
  const [, page, a, b] = location.hash.split("/");
  try {
    if (page === "users") return await usersView();
    if (page === "settings") return await settingsView();
    if (page === "check") return await check();
    if (page === "saved") return show(h("h1", {}, "保存しました"), h("p", {}, `${a}人分を保存しました。`), h("div", { class: "row" }, h("button", { class: "pri", onclick: () => go("#/") }, "ホームへ"), h("button", { onclick: () => go(`#/browse/${month}`) }, "記録を見る")));
    if (page === "rec" && /^U-\d{3}$/.test(a ?? "") && monthKey(b)) { month = monthKey(b); return await record(a, month); }
    if (page === "person" && /^U-\d{3}$/.test(a ?? "") && monthKey(b)) { month = monthKey(b); return await person(a, month); }
    if (page === "browse") { month = monthKey(a) ?? month; return await browse(month); }
    if (page === "history" && /^U-\d{3}$/.test(a ?? "")) return await history(a);
    if (page === "print" && monthKey(b) && (a === "all" || /^U-\d{3}$/.test(a))) return await printView(a, monthKey(b));
    return await home();
  } catch (e) {
    show(h("div", { class: "notice bad" }, `エラーが起きました：${e.message}`), h("button", { onclick: () => go("#/") }, "ホームへ"));
    console.error(e);
  }
}
addEventListener("hashchange", route);
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
await route();
window.__ready = true;
