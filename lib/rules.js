// AIを使わない仕分け（規則方式）。キー不要・無料・内容はこの端末の外に出ない。
// 話し方の決まり：「50番、」のあとに、区分の名前を先に言う。
//   例）身体機能、歩行は安定しています。評価、一部達成。バイタル、体温36.5、血圧120の80、脈拍72。備考、…
// 区分の名前で始まった文から、次の区分の名前まで、同じ区分に入る。区分の名前が見つからない文は、捨てずに「未分類」にして、人が選ぶ。
// 言い回しは、言いよどみの削除と、確実な範囲の常体への置き換えだけ行う。

export const UNSORTED = "（未分類）";
export const UNSORTED_COLUMN = "仕分け先を選んでください";

const FILLERS = /(?:えーっと|えーと|えー|あのー|あの|まあ|なんか|といいますか)[、]?/g;
const SPEAKER = /^([^\s：:。、]{1,10})[：:]/;
const PARTICLES = /[はをがもでですにしよう、。,\s]/g;

// 確実に変換できる言い回しだけ（長いものを先に）。これ以外の敬体は、そのまま残す。
const PLAIN = [
  ["いたしました", "した"], ["いたします", "する"],
  ["ていませんでした", "ていなかった"], ["ありませんでした", "なかった"], ["ていました", "ていた"],
  ["ていません", "ていない"], ["ています", "ている"], ["ありました", "あった"], ["あります", "ある"],
  ["ありません", "ない"], ["できました", "できた"], ["できます", "できる"], ["できません", "できない"],
  ["なりました", "なった"], ["なります", "なる"], ["しました", "した"], ["しません", "しない"],
  ["します", "する"], ["でした", "だった"], ["ですが", "だが"],
];

export function normalize(sentence) {
  let s = sentence.replace(FILLERS, "").trim();
  for (const [a, b] of PLAIN) s = s.split(a).join(b);
  s = s.replace(/です(?=[。！？]|$)/g, "だ");
  return /[ぁ-んァ-ヶ一-龥]/.test(s) ? s.replace(/\s+/g, "") : s;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MARK = "\x1f"; // 句読点のない話し言葉で、区分の名前の前に入れる区切り（文の境目）

/** 句読点が無い話し言葉（スマホの音声入力）でも仕分けられるよう、区分の名前と「評価＋達成」の前に区切りを入れる。
 *  「社会」「健康」「共有」のような短い呼び名は、普通の言葉に紛れるので、文の途中の区切りには使わない。 */
export function presplit(text, cfg) {
  const names = new Set();
  for (const t of Object.keys(cfg.targets)) {
    for (const w of [t, t.replace("・", ""), ...(cfg.aliases[t] ?? [])]) if (w.length >= 3 || w === t) names.add(w);
  }
  const alt = [...names].sort((a, b) => b.length - a.length).map(escapeRe).join("|");
  const re = new RegExp(`${alt}|評価(?=[、，,\\s]*(?:は|が)?[、，,\\s]*(?:一部達成|達成|継続中|継続))`, "g");
  let out = "";
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index && !"。！？\n".includes(text[m.index - 1]) && text[m.index - 1] !== MARK) {
      out += text.slice(last, m.index) + MARK;
      last = m.index;
    }
  }
  return out + text.slice(last);
}

/** 文に分ける（。！？の直後と、改行・区切りで）。 */
export function splitSentences(text) {
  const out = [];
  let cur = "";
  for (const ch of text) {
    if (ch === "\n" || ch === MARK) { out.push(cur); cur = ""; continue; }
    cur += ch;
    if ("。！？".includes(ch)) { out.push(cur); cur = ""; }
  }
  out.push(cur);
  return out;
}

/** 文に含まれる区分の名前（いちばん前、同じ位置なら長いもの）。{target, pos, len} または null。 */
function heading(sent, aliases, targets) {
  let best = null;
  for (const [target, names] of Object.entries(aliases)) {
    if (!(target in targets)) continue;
    for (const nm of names) {
      const i = sent.indexOf(nm);
      if (i >= 0 && (best === null || i < best.pos || (i === best.pos && nm.length > best.len))) best = { target, pos: i, len: nm.length };
    }
  }
  return best;
}

/** 「身体機能、歩行は…」のように、区分の名前＋読点で区切って言った名前は、記録の文から外す。 */
function stripHeading(sent, found) {
  if (found && found.pos === 0 && "、，,：:".includes(sent.slice(found.len, found.len + 1) || "\0")) return sent.slice(found.len + 1).trim();
  // 句読点のない話し言葉：名前の直後が助詞でなければ、名前を外す（「身体機能 歩行は…」「身体機能歩行は…」）
  if (found && found.pos === 0) {
    const nxt = sent.slice(found.len, found.len + 1);
    if (!nxt || /\s/.test(nxt) || !"はがのにをもでとへや".includes(nxt)) return sent.slice(found.len).replace(/^[\s　、，,]+/, "").trim();
  }
  return sent;
}

const VITALS = [
  ["体温", /体温\s*(?:は|が)?\s*(\d{2}(?:[.．点]\d)?)\s*(?:度|℃)?/],
  ["血圧", /血圧\s*(?:は|が)?\s*(\d{2,3})\s*(?:の|\/|／|-|ー|、|,)\s*(\d{2,3})/],
  ["脈拍", /(?:脈拍|脈)\s*(?:は|が)?\s*(\d{2,3})/],
];
const EVAL = /(一部達成|達成(?!感)|継続中|継続)/;

/**
 * 原本の区分（身体機能・社会交流・健康・医療・バイタル・備考）に仕分ける。
 * cfg: {targets, aliases}（aliases は、疾患ごとの言葉を足したもの）
 * バイタルは、「体温36.5、血圧120の80、脈拍72」から数字を拾う。評価は、達成・一部達成・継続中。
 * 戻り値：[{target, column, speaker, text, quote}]
 */
export function sortReadForm(cfg, convo) {
  const rows = [];
  const { targets, aliases } = cfg;
  let current = null;
  const add = (target, column, speaker, text, quote) => rows.push({ target, column, speaker, text, quote });

  for (const raw of splitSentences(presplit(convo, cfg))) {
    let sent = raw.trim();
    if (!sent) continue;
    let speaker = "職員";
    const sp = SPEAKER.exec(sent);
    if (sp) {
      speaker = { 家族: "家族", ご家族: "家族", 本人: "本人" }[sp[1]] ?? "職員";
      sent = sent.slice(sp[0].length).trim();
    }
    if (!sent) continue;

    const found = heading(sent, aliases, targets);
    const body = stripHeading(sent, found);
    const target = found ? found.target : current;
    if (found && found.pos === 0) current = target;
    const n = sent.normalize("NFKC");

    // バイタルの数字（どの区分の途中でも拾う）
    const used = [];
    for (const [col, re] of VITALS) {
      const v = re.exec(n);
      if (!v) continue;
      const text = col === "体温" ? v[1].replace("．", ".").replace("点", ".") : col === "血圧" ? `${Number(v[1])}/${Number(v[2])}` : String(Number(v[1]));
      add("バイタル", col, speaker, text, sent);
      used.push(v[0]);
    }
    if (used.length) {
      let rest = n;
      for (const u of used) rest = rest.split(u).join("");
      rest = rest.replace(/[はをがもでですにしよう、。,\s]|バイタル/g, "");
      if (rest.length > 6) add(UNSORTED, UNSORTED_COLUMN, speaker, normalize(body), sent);
      continue;
    }

    // 評価（達成・一部達成・継続中）
    const ev = EVAL.exec(n);
    if (ev && target && (targets[target] ?? []).includes("評価")) {
      const words = ["一部達成", "達成", "継続中", "継続", "評価", ...(aliases[target] ?? [])].map(escapeRe);
      const core = n.replace(new RegExp(words.join("|"), "g"), "").replace(PARTICLES, "");
      if (n.includes("評価") || core.length <= 6) {
        add(target, "評価", speaker, ev[1].startsWith("継続") ? "継続中" : ev[1], sent);
        if (core.length > 6) add(target, "内容", speaker, normalize(body), sent);
        continue;
      }
    }

    const text = normalize(body);
    if (!text) continue;
    if (!target || !(targets[target] ?? []).includes("内容")) add(UNSORTED, UNSORTED_COLUMN, speaker, text, sent);
    else add(target, "内容", speaker, text, sent);
  }
  return rows;
}
