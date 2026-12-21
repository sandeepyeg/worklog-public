// Privacy filter: every piece of text sent to the AI passes through `redact` first.
//
// - Listed terms are swapped for their replacement ("Acme Corp" → "Client A"),
//   case-insensitively and on whole words only.
// - Email addresses are always replaced with "[email]".
// - `restore` swaps replacements in the AI's output back to the real terms, so
//   your own log reads naturally. Only exact (case-sensitive) replacements are
//   restored, which is why replacements should be distinctive, e.g. "Client A".

export type PrivacyTerm = { term: string; replacement: string };

export type PrivacyFilter = {
  redact: (text: string) => string;
  restore: (text: string) => string;
};

const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

// Word boundaries that also work for non-ASCII letters.
const START = "(?<![\\p{L}\\p{N}_])";
const END = "(?![\\p{L}\\p{N}_])";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function alternation(values: string[]) {
  // Longest first, so "Acme Corp" wins over "Acme".
  return [...values]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join("|");
}

export function createPrivacyFilter(terms: PrivacyTerm[]): PrivacyFilter {
  const usable = terms
    .map((t) => ({ term: t.term.trim(), replacement: t.replacement.trim() }))
    .filter((t) => t.term && t.replacement);

  const byTerm = new Map(usable.map((t) => [t.term.toLowerCase(), t.replacement]));
  const byReplacement = new Map<string, string>();
  for (const t of usable)
    if (!byReplacement.has(t.replacement)) byReplacement.set(t.replacement, t.term);

  const termRe = usable.length
    ? new RegExp(`${START}(?:${alternation([...byTerm.keys()])})${END}`, "giu")
    : null;
  const replacementRe = usable.length
    ? new RegExp(`${START}(?:${alternation([...byReplacement.keys()])})${END}`, "gu")
    : null;

  return {
    redact(text) {
      let result = text.replace(EMAIL_RE, "[email]");
      if (termRe)
        result = result.replace(termRe, (match) => byTerm.get(match.toLowerCase()) ?? match);
      return result;
    },
    restore(text) {
      if (!replacementRe) return text;
      return text.replace(replacementRe, (match) => byReplacement.get(match) ?? match);
    },
  };
}

/** Apply `restore` to every string inside a JSON-like value. */
export function restoreDeep<T>(value: T, restore: (text: string) => string): T {
  if (typeof value === "string") return restore(value) as T;
  if (Array.isArray(value)) return value.map((v) => restoreDeep(v, restore)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, restoreDeep(v, restore)]),
    ) as T;
  }
  return value;
}
