// A deliberately small Markdown subset: the AI returns structured JSON, and we
// render it to Markdown ourselves. Users may edit it freely; anything outside
// the subset is shown as plain paragraphs.
//
//   ## Heading        - bullet        - [ ] open item        - [x] done item

export type MarkdownSection = { title: string; items: string[]; checklist?: boolean };

export type MarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "list"; items: { text: string; checked?: boolean }[] }
  | { type: "paragraph"; text: string };

function clean(item: string) {
  return item
    .replace(/\s+/g, " ")
    .replace(/^(?:[-*]\s+|•\s*)/, "") // a leading bullet, but not the * of **bold**
    .trim();
}

/** Render sections, skipping empty ones. */
export function sectionsToMarkdown(sections: MarkdownSection[], intro?: string): string {
  const parts: string[] = [];
  if (intro?.trim()) parts.push(intro.trim());
  for (const section of sections) {
    const items = section.items.map(clean).filter(Boolean);
    if (!items.length) continue;
    const bullet = section.checklist ? "- [ ] " : "- ";
    parts.push(`## ${section.title}\n${items.map((i) => `${bullet}${i}`).join("\n")}`);
  }
  return parts.join("\n\n");
}

const HEADING_RE = /^(#{1,3})\s+(.*)$/;
const ITEM_RE = /^\s*[-*]\s+(?:\[( |x|X)\]\s+)?(.*)$/;

export function parseMarkdown(markdown: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  };

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    const heading = HEADING_RE.exec(line);
    const item = ITEM_RE.exec(line);

    if (!line.trim()) {
      flushParagraph();
    } else if (heading) {
      flushParagraph();
      blocks.push({
        type: "heading",
        level: heading[1].length as 1 | 2 | 3,
        text: heading[2].trim(),
      });
    } else if (item) {
      flushParagraph();
      const entry = {
        text: item[2].trim(),
        checked: item[1] === undefined ? undefined : item[1].toLowerCase() === "x",
      };
      const last = blocks.at(-1);
      if (last?.type === "list") last.items.push(entry);
      else blocks.push({ type: "list", items: [entry] });
    } else {
      paragraph.push(line.trim());
    }
  }
  flushParagraph();
  return blocks;
}

/** Plain text for Telegram and copy-paste: "Done:" headings and "•" bullets. */
export function markdownToPlainText(markdown: string): string {
  return parseMarkdown(markdown)
    .map((block) => {
      const text = (s: string) => s.replace(/\*\*(.+?)\*\*/g, "$1");
      if (block.type === "heading") return `${text(block.text)}:`;
      if (block.type === "paragraph") return text(block.text);
      return block.items
        .map((i) => `${i.checked === undefined ? "•" : i.checked ? "☑" : "☐"} ${text(i.text)}`)
        .join("\n");
    })
    .join("\n\n")
    .replace(/:\n\n(?=[•☐☑])/g, ":\n");
}
