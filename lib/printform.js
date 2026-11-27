// 紙の原本（モニタリング報告書）と同じ見た目の表。A4横1枚。印刷はブラウザの印刷から。
import { FORM } from "./data.js";
import { vitalsText } from "./records.js";

const W = [14, 26, 6, 16, 24, 20, 30]; // 列の幅（原本の Excel と同じ比率）
const H = { 1: 30, 2: 8, 3: 28, 4: 28, 5: 12, 6: 22, 7: 78, 8: 78, 9: 78, 10: 78, 11: 12 };
const SCALE = 0.85; // 1枚に収めるための縮め具合

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "style") e.style.cssText = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}

const checkboxText = (value) => FORM.checkbox["評価"].map((o) => (o === value ? "■" : "□") + o);

/** 1人1か月分の「紙」。header: {報告日, 作成者名}。 */
export function paper({ office, userId, month, header, cells }) {
  const title = `${office.officeName || ""}${office.officeNumber ? `（事業所番号：${office.officeNumber}）` : ""}　モニタリング報告書　　${Number(month.slice(5)) || ""}月提供分`;
  const cell = (cls, text, attrs = {}) => el("td", { class: cls, ...attrs }, ...(Array.isArray(text) ? text : [text]));
  const lines = (arr) => arr.flatMap((t, i) => (i ? [el("br"), t] : [t]));
  const rows = [];
  const tr = (n, ...tds) => rows.push(el("tr", { style: `height:${(H[n] ?? 26) * SCALE}pt` }, ...tds));

  tr(1, cell("title", title, { colspan: 7 }));
  tr(2, cell("gap", "", { colspan: 7 }));
  tr(3, cell("lbl", "利用者氏名"), cell("", userId), cell("lbl c", "様"), cell("lbl", "作成年月日"), cell("", header["報告日"] ?? ""), cell("lbl", "居宅事業所"), cell("", ""));
  tr(4, cell("lbl", "生年月日"), cell("", "", { colspan: 2 }), cell("lbl", "作成者名"), cell("", header["作成者名"] ?? ""), cell("lbl", "担当ケアマネージャー"), cell("", ""));
  tr(5, cell("gap", "", { colspan: 7 }));
  tr(6, cell("", ""), cell("", "", { colspan: 3 }), cell("lbl c", "評価"), cell("", ""), cell("", ""));
  for (const [i, t] of ["身体機能", "社会交流", "健康・医療", "バイタル"].entries()) {
    const body = t === "バイタル" ? lines(vitalsText(cells).split("\n")) : lines((cells[`${t}|内容`] ?? "").split("\n"));
    tr(7 + i, cell("lbl b", t), cell("body", body, { colspan: 3 }), cell("eval", lines(checkboxText(cells[`${t}|評価`]))), cell("", ""), cell("", ""));
  }
  tr(11, cell("gap", "", { colspan: 7 }));
  const memo = (cells["備考|内容"] ?? "").split("\n").filter(Boolean);
  rows.push(el("tr", { style: `height:${104 * SCALE}pt` }, el("td", { class: "memo", colspan: 7 }, el("b", {}, "備考"), memo.length ? el("br") : null, ...lines(memo))));

  return el("table", { class: "paper" }, el("colgroup", {}, ...W.map((w) => el("col", { style: `width:${(w / 136) * 100}%` }))), el("tbody", {}, ...rows));
}
