// 入力に個人情報が混ざっていないかの検査とマスク。「個人情報は入れない」運用を支える。
// 氏名は登録しない運用なので、形から探す（〇〇さん、電話番号、住所、生年月日など）。完全には防げない。
// ※ 古いiPhoneのSafariでも動くよう、後読み（lookbehind）は使わない。

const D = "[0-9０-９]";
const KANJI = "一-龥々〆";
const HON = "(?:さん|様|ちゃん|くん|君|殿)";

// 「〇〇さん」でも人名ではない語（家族の呼び方・職種など）。これで終わる語は人名とみなさない。
const RELATION = (
  "ご家族 家族 娘 息子 妻 夫 長女 長男 次女 次男 三女 三男 孫 嫁 婿 兄 姉 弟 妹 母 父 祖母 祖父 叔母 叔父 " +
  "ご本人 本人 皆 みな 職員 看護師 看護 介護 先生 医師 ドクター ケアマネ 相談員 奥 旦那 隣 近所 お客 " +
  "利用者 ご利用者 ご夫婦 ご主人 ご近所 他の利用者 担当 部長 施設長 管理者 ヘルパー 運転手 ご親族 親族 友人 お友達"
).split(" ");

const isRelation = (w) => RELATION.includes(w) || RELATION.some((r) => w.endsWith(r));

// [種類, 正規表現, 直前に来てはいけない文字, 直後に来てはいけない文字]
const PATTERNS = [
  ["電話", new RegExp(`0${D}{1,4}-${D}{1,4}-${D}{3,4}|0${D}{9,10}`, "g"), new RegExp(D), new RegExp(D)],
  ["郵便番号", new RegExp(`〒?${D}{3}-${D}{4}`, "g"), null, null],
  ["生年月日", new RegExp(`(?:明治|大正|昭和|平成|令和)\\s?${D}{1,2}年\\s?${D}{1,2}月\\s?${D}{1,2}日|(?:19|20)${D}{2}[/\\-.年]\\s?${D}{1,2}[/\\-.月]\\s?${D}{1,2}日?`, "g"), new RegExp(D), null],
  ["メール", /[\w.+-]+@[\w-]+\.[\w.-]+/g, null, null],
  ["住所", new RegExp(`[${KANJI}]{1,4}[都道府県][${KANJI}ぁ-んァ-ヶー]{1,8}[市区町村][${KANJI}ぁ-んァ-ヶー0-9０-９\\-丁目番地号]*`, "g"), null, null],
  ["番号", new RegExp(`${D}{10}`, "g"), new RegExp(D), new RegExp(D)],
];

const NAME = new RegExp(`([${KANJI}]{1,4}|[ァ-ヶー]{2,6})${HON}`, "y");
const NAME_NOT_BEFORE = new RegExp(`[${KANJI}ァ-ヶー]`);

/** 見つけたもの：[{kind, text}]。長い語に含まれる短い語は除く。 */
export function scan(text) {
  const found = [];
  // 人名：「山田さん」。直前が漢字・カナの位置からは始めない（別の語の一部なので。後読みの代わり）
  for (let i = 0; i < text.length; ) {
    if (i > 0 && NAME_NOT_BEFORE.test(text[i - 1])) {
      i += 1;
      continue;
    }
    NAME.lastIndex = i;
    const m = NAME.exec(text);
    if (m) {
      if (!isRelation(m[1])) found.push({ kind: "氏名", text: m[0] });
      i += m[0].length;
    } else {
      i += 1;
    }
  }
  for (const [kind, re, notBefore, notAfter] of PATTERNS) {
    for (const m of text.matchAll(re)) {
      const b = m.index > 0 ? text[m.index - 1] : "";
      const a = text[m.index + m[0].length] ?? "";
      if ((notBefore && b && notBefore.test(b)) || (notAfter && a && notAfter.test(a))) continue;
      found.push({ kind, text: m[0] });
    }
  }
  return found.filter((f) => !found.some((g) => g.text !== f.text && g.text.includes(f.text)));
}

/** 見つけた語を [氏名] などに置き換える。{text, findings}。 */
export function mask(text) {
  const findings = scan(text);
  let out = text;
  for (const f of [...findings].sort((x, y) => y.text.length - x.text.length)) {
    out = out.split(f.text).join(`[${f.kind}]`);
  }
  return { text: out, findings };
}

export const TOKENS = ["氏名", "電話", "郵便番号", "生年月日", "メール", "住所", "番号"].map((k) => `[${k}]`);

/** 出力文に、マスクの印が残っていないか。 */
export const hasToken = (text) => TOKENS.some((t) => text.includes(t));
