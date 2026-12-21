// Entry tags: an optional prefix that classifies a note. Shared by the web app and the bot.
//
//   "mtg: launch moved to 15th"          → meeting, "launch moved to 15th"
//   "mtg w product: launch moved"        → meeting, "w product: launch moved"
//   "todo send release checklist"        → todo,    "send release checklist"
//   "win: shipped payment retries"       → win,     "shipped payment retries"
//   "meeting with design went well"      → note     (full words need a colon)

export const ENTRY_KINDS = ["note", "meeting", "todo", "win"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

const TAG_KINDS: Record<string, EntryKind> = {
  note: "note",
  mtg: "meeting",
  meeting: "meeting",
  todo: "todo",
  win: "win",
};

// Any tag followed by ":", or the short tags "mtg"/"todo" followed by a space.
const TAG_RE = /^(?:(note|mtg|meeting|todo|win)\s*:|(mtg|todo)\s+)\s*/i;

export function parseTaggedText(input: string): { kind: EntryKind; text: string } {
  const trimmed = input.trim();
  const match = TAG_RE.exec(trimmed);
  if (!match) return { kind: "note", text: trimmed };

  const text = trimmed.slice(match[0].length).trim();
  // A bare tag with nothing after it is just a note.
  if (!text) return { kind: "note", text: trimmed };

  const tag = (match[1] ?? match[2]).toLowerCase();
  return { kind: TAG_KINDS[tag], text };
}

// #hashtags mark projects: "fixed retry bug #payments" → ["payments"]. They must
// start with a letter, so ticket and PR numbers like "#123" aren't projects.
const HASHTAG_RE = /(?<![\p{L}\p{N}_&#/])#(\p{L}[\p{L}\p{N}_-]{0,49})/gu;

export function extractHashtags(text: string): string[] {
  const tags = new Set<string>();
  for (const match of text.matchAll(HASHTAG_RE))
    tags.add(match[1].replace(/[-_]+$/, "").toLowerCase());
  return [...tags].filter(Boolean);
}

/** Normalise a project name typed by the user ("#Payments" → "payments"). */
export function normalizeTag(value: string): string {
  return value.trim().replace(/^#/, "").toLowerCase();
}
