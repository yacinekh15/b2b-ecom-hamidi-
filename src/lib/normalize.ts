/**
 * Same rules as public.normalize_search() in the database: lower case,
 * no accents, Arabic without tashkeel/tatweel, أ إ آ → ا, ى → ي, ة → ه,
 * Arabic digits → 0-9, single spaces.
 */
export function normalizeSearch(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string) {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/**
 * "jvel" vs "Javel 1 L" → "Javel": the word of the name closest to the
 * query, or null when the name already contains what was typed.
 */
export function didYouMean(query: string, names: string[]): string | null {
  const q = normalizeSearch(query);
  if (q.length < 2 || names.length === 0) return null;
  if (names.some((n) => normalizeSearch(n).includes(q))) return null;
  let best: { word: string; d: number } | null = null;
  for (const name of names.slice(0, 3)) {
    for (const word of name.split(/[\s,()/-]+/).filter((w) => w.length >= 2)) {
      const d = levenshtein(q, normalizeSearch(word));
      if (!best || d < best.d) best = { word, d };
    }
  }
  return best && best.d <= Math.max(2, Math.ceil(q.length / 2)) ? best.word : null;
}
