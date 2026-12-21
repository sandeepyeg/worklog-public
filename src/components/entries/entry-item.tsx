"use client";

import { Bot, Ellipsis, Monitor, Pencil, Send, Trash2 } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { EntryKindBadge } from "@/components/entries/entry-kind-badge";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatTime } from "@/lib/dates";
import type { EntryKind } from "@/lib/tags";
import { deleteEntryAction, editEntryAction } from "@/server/actions/entries";

export type TimelineEntry = {
  id: string;
  createdAt: Date;
  source: "telegram" | "web" | "voice" | "mcp";
  sourceClient?: string | null;
  sourceUrl?: string | null;
  kind: EntryKind;
  rawText: string;
  polishedText?: string | null;
  editedAt: Date | null;
  /** True while an optimistic entry is still being saved. */
  pending?: boolean;
};

const TAG_PREFIX: Partial<Record<EntryKind, string>> = {
  meeting: "mtg: ",
  todo: "todo: ",
  win: "win: ",
};

function SourceIcon({ source }: { source: TimelineEntry["source"] }) {
  const Icon = source === "mcp" ? Bot : source === "web" ? Monitor : Send;
  const label =
    source === "mcp"
      ? "Logged by an AI tool"
      : source === "web"
        ? "Added on the web"
        : "Sent from Telegram";
  return (
    <span title={label} className="text-muted-foreground">
      <Icon aria-hidden className="size-3.5" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function EditForm({ entry, onDone }: { entry: TimelineEntry; onDone: () => void }) {
  const id = useId();
  // Show the tag so it can be changed along with the text.
  const [text, setText] = useState(`${TAG_PREFIX[entry.kind] ?? ""}${entry.rawText}`);
  const [pending, startTransition] = useTransition();

  function save() {
    const value = text.trim();
    if (!value) return;
    startTransition(async () => {
      const result = await editEntryAction(entry.id, value);
      if (result.ok) {
        toast.success("Note updated");
        onDone();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Label htmlFor={id} className="sr-only">
        Edit note
      </Label>
      <Textarea
        id={id}
        autoFocus
        // Start with the cursor at the end of the existing text.
        onFocus={(event) => event.currentTarget.setSelectionRange(text.length, text.length)}
        value={text}
        maxLength={8000}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onDone();
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            save();
          }
        }}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending || !text.trim()}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

export function EntryItem({ entry, timeZone }: { entry: TimelineEntry; timeZone: string }) {
  const [editing, setEditing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, startDelete] = useTransition();
  const time = formatTime(entry.createdAt, timeZone);

  function remove() {
    startDelete(async () => {
      const result = await deleteEntryAction(entry.id);
      setConfirmOpen(false);
      if (result.ok) toast.success("Note deleted");
      else toast.error(result.error);
    });
  }

  return (
    <li
      className="group relative flex gap-4 py-4 aria-busy:opacity-60"
      aria-busy={entry.pending || deleting || undefined}
    >
      <time
        dateTime={entry.createdAt.toISOString()}
        className="text-muted-foreground w-11 shrink-0 pt-0.5 font-mono text-xs tabular-nums"
      >
        {time}
      </time>
      <div className="min-w-0 flex-1 space-y-2">
        {editing ? (
          <EditForm entry={entry} onDone={() => setEditing(false)} />
        ) : (
          <>
            <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
              {entry.rawText}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <EntryKindBadge kind={entry.kind} />
              <SourceIcon source={entry.source} />
              {entry.sourceClient ? (
                <span className="text-muted-foreground text-xs">{entry.sourceClient}</span>
              ) : null}
              {entry.sourceUrl ? (
                <a
                  href={entry.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs underline underline-offset-4"
                >
                  View source
                </a>
              ) : null}
              {entry.editedAt ? (
                <span className="text-muted-foreground text-xs">edited</span>
              ) : null}
            </div>
          </>
        )}
      </div>
      {!editing && !entry.pending ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for note at ${time}`}
                className="shrink-0 opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 md:opacity-0 md:group-hover:opacity-100"
              >
                <Ellipsis aria-hidden />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-36">
            <DropdownMenuItem onClick={() => setEditing(true)}>
              <Pencil aria-hidden />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => setConfirmOpen(true)}>
              <Trash2 aria-hidden />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this note?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <Button variant="destructive" onClick={remove} disabled={deleting}>
              {deleting ? "Deleting…" : "Delete"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
