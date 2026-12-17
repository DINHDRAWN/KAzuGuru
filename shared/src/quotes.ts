/**
 * Finding a quoted passage on a page (A3, A4, rule 4). The server uses it to check every quote of
 * an answer; the app uses the same code to highlight the passage, so the two cannot disagree.
 *
 * A quote counts as found only if it appears on the page word for word. These differences do not
 * count, because they come from how a PDF lays out text, not from what it says:
 * - spaces and line breaks of any number and kind
 * - a word split by a hyphen at the end of a line ("corre-\nlated")
 * - typographic quotes, apostrophes and dashes, and ligatures such as "ﬁ"
 * Letters, their case, numbers and punctuation must match.
 */

/** Shorter quotes prove nothing: almost any page contains them. */
export const MIN_QUOTE_CHARS = 12;
export const MAX_QUOTE_CHARS = 600;

const CHAR_MAP: Record<string, string> = {
  '‘': "'",
  '’': "'",
  '‚': "'",
  '‛': "'",
  '′': "'",
  '“': '"',
  '”': '"',
  '„': '"',
  '‟': '"',
  '«': '"',
  '»': '"',
  '″': '"',
  '‐': '-',
  '‑': '-',
  '‒': '-',
  '–': '-',
  '—': '-',
  '−': '-',
  '…': '...',
  'ﬀ': 'ff',
  'ﬁ': 'fi',
  'ﬂ': 'fl',
  'ﬃ': 'ffi',
  'ﬄ': 'ffl',
};

interface Normalized {
  text: string;
  /** For each character of `text`, the index of the character on the page it came from. */
  from: number[];
}

const LETTER = /\p{L}/u;

/**
 * The page text with the differences above removed. `joinHyphens` decides whether a hyphen at a
 * line end is dropped ("corre-lated" → "correlated") or kept ("data-driven"); both are tried.
 */
function normalize(text: string, joinHyphens: boolean): Normalized {
  const out: string[] = [];
  const from: number[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === '­') {
      // A soft hyphen is invisible.
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      let j = i;
      while (j < text.length && /\s/.test(text[j]!)) j++;
      if (out.length > 0 && j < text.length) {
        out.push(' ');
        from.push(i);
      }
      i = j;
      continue;
    }
    const mapped = CHAR_MAP[ch] ?? ch;
    if (mapped === '-' && out.length > 0 && LETTER.test(out[out.length - 1]!)) {
      // A hyphen followed by a line break, between two letters, splits a word.
      let j = i + 1;
      let lineBreak = false;
      while (j < text.length && /\s/.test(text[j]!)) {
        if (text[j] === '\n' || text[j] === '\r') lineBreak = true;
        j++;
      }
      if (lineBreak && j < text.length && LETTER.test(text[j]!)) {
        if (!joinHyphens) {
          out.push('-');
          from.push(i);
        }
        i = j;
        continue;
      }
    }
    for (const c of mapped) {
      out.push(c);
      from.push(i);
    }
    i++;
  }
  return { text: out.join(''), from };
}

/** The quote as it is compared: normalized, without quotation marks or "..." around it. */
export function cleanQuote(quote: string): string {
  let text = normalize(quote, true).text.trim();
  for (;;) {
    const next = text
      .replace(/^(\.\.\.|["'])\s*/, '')
      .replace(/\s*(\.\.\.|["'])$/, '')
      .trim();
    if (next === text) return text;
    text = next;
  }
}

/**
 * Where the quote is on the page, as character positions in the page text (end exclusive), or
 * null if it is not on the page, or too short to prove anything.
 */
export function findQuote(pageText: string, quote: string): { start: number; end: number } | null {
  const wanted = cleanQuote(quote);
  if (wanted.length < MIN_QUOTE_CHARS || wanted.length > MAX_QUOTE_CHARS) return null;
  for (const joinHyphens of [true, false]) {
    const page = normalize(pageText, joinHyphens);
    const at = page.text.indexOf(wanted);
    if (at >= 0) return { start: page.from[at]!, end: page.from[at + wanted.length - 1]! + 1 };
  }
  return null;
}
