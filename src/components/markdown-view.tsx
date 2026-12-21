import { Fragment } from "react";

import { parseMarkdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";

/** Renders **bold** spans; everything else is plain text (no HTML is ever injected). */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
          <strong key={i} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <Fragment key={i}>{part.replace(/^_(.+)_$/, "$1")}</Fragment>
        ),
      )}
    </>
  );
}

export function MarkdownView({ markdown, className }: { markdown: string; className?: string }) {
  const blocks = parseMarkdown(markdown);

  return (
    <div className={cn("space-y-3 text-sm leading-relaxed", className)}>
      {blocks.map((block, i) => {
        if (block.type === "heading") {
          return (
            <h3
              key={i}
              className="text-muted-foreground pt-1 text-xs font-semibold tracking-wide uppercase"
            >
              <Inline text={block.text} />
            </h3>
          );
        }
        if (block.type === "paragraph") {
          return (
            <p key={i} className="break-words">
              <Inline text={block.text} />
            </p>
          );
        }
        const checklist = block.items.some((item) => item.checked !== undefined);
        return (
          <ul key={i} className={cn("space-y-1", checklist ? "list-none" : "list-disc pl-5")}>
            {block.items.map((item, j) => (
              <li key={j} className="break-words">
                {item.checked !== undefined ? (
                  <span className="flex gap-2">
                    <span aria-hidden className="text-muted-foreground">
                      {item.checked ? "☑" : "☐"}
                    </span>
                    <span className={cn(item.checked && "text-muted-foreground line-through")}>
                      <span className="sr-only">{item.checked ? "Done: " : "To do: "}</span>
                      <Inline text={item.text} />
                    </span>
                  </span>
                ) : (
                  <Inline text={item.text} />
                )}
              </li>
            ))}
          </ul>
        );
      })}
    </div>
  );
}
