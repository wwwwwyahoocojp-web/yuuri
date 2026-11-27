// 記録の組み立て。話した内容 → 確認用の項目 → 欄ごとの文章（セル）→ 保存。
import { mask, hasToken } from "./hygiene.js";
import { sortReadForm, UNSORTED } from "./rules.js";
import { FORM, PROFILES } from "./data.js";

/** 疾患ごとの言い回し（プロファイル）を、区分の呼び名に足した設定。 */
export function makeConfig(profileName = "") {
  const aliases = Object.fromEntries(Object.entries(FORM.aliases).map(([k, v]) => [k, [...v]]));
  const rows = profileName ? (PROFILES[profileName] ?? []) : []; // 疾患の言い回しは、選んだときだけ
  for (const r of rows) {
    if (r.category && aliases[r.category]) {
      for (const w of r.say ?? []) if (!aliases[r.category].includes(w)) aliases[r.category].push(w);
    }
  }
  return { targets: FORM.targets, aliases };
}

export const cellKey = (target, column) => `${target}|${column}`;

/** 初期値（評価＝一部達成）を、まだ入っていない欄に補う。入っている値は変えない。 */
export function withDefaults(cells) {
  const out = { ...cells };
  for (const [col, val] of Object.entries(FORM.defaultValues)) {
    for (const [t, cols] of Object.entries(FORM.targets)) {
      if (cols.includes(col) && !(cellKey(t, col) in out)) out[cellKey(t, col)] = val;
    }
  }
  return out;
}

export function itemsToCells(items) {
  const cells = {};
  for (const it of items) {
    if (!it.approved || !it.text) continue;
    const k = cellKey(it.target, it.column);
    const lines = (cells[k] ??= []);
    if (!lines.includes(it.text)) lines.push(it.text);
  }
  return Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, v.join("\n")]));
}

export function cellsToItems(cells) {
  const out = [];
  for (const [k, text] of Object.entries(cells)) {
    const [target, column] = k.split("|");
    for (const line of String(text).split("\n")) if (line.trim()) out.push({ target, column, text: line.trim(), approved: true });
  }
  return out;
}

/** バイタルの数字が、ありえる範囲か。問題があれば理由、なければ null。「125〜130」のような幅のある値は、両端を確かめる。 */
export function vitalIssue(column, text) {
  const rg = FORM.vitalsRanges;
  const ends = (x) => String(x).split("〜").map(Number);
  const inRange = (xs, [lo, hi]) => xs.every((v) => Number.isFinite(v) && v >= lo && v <= hi);
  if (column === "体温") return inRange(ends(text), rg["体温"]) ? null : "体温の数字が範囲外です";
  if (column === "脈拍") return inRange(ends(text), rg["脈拍"]) ? null : "脈拍の数字が範囲外です";
  if (column === "血圧") {
    const m = /^([\d〜]+)\/([\d〜]+)$/.exec(text);
    if (!m) return "血圧の数字が範囲外です";
    const hi = ends(m[1]);
    const lo = ends(m[2]);
    return inRange(hi, rg["血圧上"]) && inRange(lo, rg["血圧下"]) && Math.min(...hi) > Math.max(...lo) ? null : "血圧の数字が範囲外です";
  }
  return null;
}

/** 1人分の話した内容から、確認用の項目を作る。個人情報らしき語はマスクして知らせる。 */
export function buildItems(cfg, rawText) {
  const m = mask(rawText);
  const rows = sortReadForm(cfg, m.text);
  const notes = m.findings.length ? [`個人情報らしき語を置き換えました: ${m.findings.map((f) => f.kind).join("、")}`] : [];
  const items = rows.map((r, i) => {
    const issues = [];
    let approved = r.target !== UNSORTED;
    if (r.target === UNSORTED) issues.push("仕分け先を選んでください");
    if (r.target === "バイタル" && r.column !== "評価") {
      const v = vitalIssue(r.column, r.text);
      if (v) { issues.push(v); approved = false; }
    }
    if (hasToken(r.text)) { issues.push("個人情報の印が残っています。直してください"); approved = false; }
    return { id: i, target: r.target, column: r.column, text: r.text, quote: r.quote, approved, issues };
  });
  // 1つしか入らない欄に、食い違う候補が複数あれば、後のものは止める
  const seen = new Map();
  for (const it of items) {
    if (!it.approved || !FORM.single.includes(it.column)) continue;
    const k = cellKey(it.target, it.column);
    if (seen.has(k) && seen.get(k) !== it.text) { it.approved = false; it.issues.push(`「${it.target} / ${it.column}」に食い違う候補があります`); }
    else seen.set(k, it.text);
  }
  return { items, notes };
}

/** 追記：選択式・1つだけの欄は置き換え、文章の欄は重複しない行だけ足す。手で変えた値は、新しい入力が無い限り残す。 */
export function mergeCells(current, incoming) {
  const cells = { ...current };
  for (const [k, text] of Object.entries(incoming)) {
    const column = k.split("|")[1];
    if (FORM.single.includes(column) || !(k in cells)) cells[k] = text;
    else {
      const have = cells[k].split("\n");
      cells[k] = [...have, ...text.split("\n").filter((t) => !have.includes(t))].join("\n");
    }
  }
  return cells;
}

/** バイタル欄（体温：36.5℃ / 血圧：… / 脈拍：…）の表示。 */
export function vitalsText(cells) {
  const t = cells["バイタル|体温"] ?? "";
  const p = cells["バイタル|血圧"] ?? "";
  const m = cells["バイタル|脈拍"] ?? "";
  return `体温：${t && /^[\d.〜]+$/.test(t) ? t + "℃" : t}\n血圧：${p}\n脈拍：${m}`;
}
