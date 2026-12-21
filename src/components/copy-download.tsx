"use client";

import { Check, Copy, Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { markdownToPlainText } from "@/lib/markdown";

/** Copy as plain text (pastes cleanly into chat) and download as Markdown. */
export function CopyDownload({ markdown, filename }: { markdown: string; filename: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdownToPlainText(markdown));
      setCopied(true);
      toast.success("Copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Your browser blocked clipboard access.");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([`${markdown}\n`], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={copy}>
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        Copy
      </Button>
      <Button variant="ghost" size="icon-sm" onClick={download} aria-label="Download as Markdown">
        <Download aria-hidden />
      </Button>
    </>
  );
}
