// 音声入力（スマホ等で文字になったもの）を、「50番、…」の区切りで人ごとに分ける。
// 続けて何人分でも話してよい。区切りは「数字＋番」（全角・半角・漢数字）。
// 音声認識は数字を取り違えることがある（15と50など）ため、分けた結果は必ず画面で確認する。

const KANJI = { "〇": 0, "零": 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

// 区切り：文頭・改行・句点・空白の直後の「50番」。漢数字は「一番多い」のような普通の言葉と紛れやすいので、
// 直後に読点か改行が続くときだけ区切りとみなす。
const MARK = /(?:([0-9０-９]{1,3})\s*番(?:の方|の人|の利用者|さん)?(?:は|が)?[、，,:：。]?\s*|([〇零一二三四五六七八九十百]{1,4})番(?:の方|の人|さん)?(?=[、，,\n])[、，,]?\s*)/y;
const BOUNDARY = /[\n。！？\s]/;

function kanjiToInt(s) {
  if (!s.includes("十") && !s.includes("百")) {
    return [...s].every((c) => c in KANJI) ? Number([...s].map((c) => KANJI[c]).join("")) : null;
  }
  let total = 0;
  let cur = 0;
  for (const c of s) {
    if (c in KANJI) cur = KANJI[c];
    else if (c === "十") { total += (cur || 1) * 10; cur = 0; }
    else if (c === "百") { total += (cur || 1) * 100; cur = 0; }
  }
  return total + cur;
}

export const numberToId = (n) => `U-${String(n).padStart(3, "0")}`;

/** {segments:[{number, userId|null, text, warnings}], notes:[...]}。同じ番号が複数回出たら、内容をつなげて注意を付ける。 */
export function splitByNumber(text, knownIds) {
  const marks = [];
  for (let i = 0; i < text.length; ) {
    if (i === 0 || BOUNDARY.test(text[i - 1])) {
      MARK.lastIndex = i;
      const m = MARK.exec(text);
      if (m) {
        const n = m[1] ? Number(m[1].normalize("NFKC")) : kanjiToInt(m[2]);
        if (n && n > 0) marks.push({ start: i, end: i + m[0].length, n });
        i += m[0].length;
        continue;
      }
    }
    i += 1;
  }
  const notes = [];
  if (!marks.length) return { segments: [], notes: ["「50番、」のように番号で始めてください。番号が見つかりません。"] };
  const head = text.slice(0, marks[0].start).trim();
  if (head) notes.push(`最初の番号より前の内容は無視しました: ${head.slice(0, 30)}`);
  const byNum = new Map();
  marks.forEach((mk, idx) => {
    const end = idx + 1 < marks.length ? marks[idx + 1].start : text.length;
    const body = text.slice(mk.end, end).trim();
    const uid = numberToId(mk.n);
    if (byNum.has(mk.n)) {
      const seg = byNum.get(mk.n);
      seg.text += "\n" + body;
      seg.warnings.push("同じ番号が複数回出たため、内容をつなげました");
      return;
    }
    const seg = { number: mk.n, userId: knownIds.has(uid) ? uid : null, text: body, warnings: [] };
    if (!knownIds.has(uid)) seg.warnings.push("登録にない番号です（「利用者」から登録できます）");
    if (!body) seg.warnings.push("内容が空です");
    byNum.set(mk.n, seg);
  });
  return { segments: [...byNum.values()], notes };
}
