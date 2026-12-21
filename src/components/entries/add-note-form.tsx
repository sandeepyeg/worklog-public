"use client";

import { Plus } from "lucide-react";
import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFocusTarget } from "@/lib/focus-intent";

const MAX_LENGTH = 8000;

/** Add-note box. ⌘/Ctrl+Enter saves. Clears immediately; the caller shows it optimistically. */
export function AddNoteForm({ onAdd }: { onAdd: (text: string) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useFocusTarget("new-note", textareaRef);

  function submit() {
    const value = text.trim();
    if (!value) return;
    setText("");
    onAdd(value);
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Label htmlFor={id} className="sr-only">
        New note
      </Label>
      <Textarea
        ref={textareaRef}
        id={id}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            submit();
          }
        }}
        maxLength={MAX_LENGTH}
        rows={3}
        placeholder="What did you work on? Start with mtg:, todo:, or win: to tag it."
        className="resize-y"
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs">
          <kbd className="font-sans">⌘/Ctrl</kbd> + <kbd className="font-sans">Enter</kbd> to save ·{" "}
          <kbd className="font-sans">n</kbd> from anywhere
        </p>
        <Button type="submit" disabled={!text.trim()}>
          <Plus aria-hidden />
          Add note
        </Button>
      </div>
    </form>
  );
}
