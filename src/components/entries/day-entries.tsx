"use client";

import { NotebookPen } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { AddNoteForm } from "@/components/entries/add-note-form";
import { EntryItem, type TimelineEntry } from "@/components/entries/entry-item";
import { parseTaggedText } from "@/lib/tags";
import { addEntryAction } from "@/server/actions/entries";

export function DayEntries({
  entries,
  timeZone,
  logDate,
  isToday,
}: {
  entries: TimelineEntry[];
  timeZone: string;
  logDate: string;
  isToday: boolean;
}) {
  const [optimisticEntries, addOptimistic] = useOptimistic(
    entries,
    (state, entry: TimelineEntry) => [...state, entry],
  );
  const [, startTransition] = useTransition();

  function add(text: string) {
    startTransition(async () => {
      const { kind, text: rawText } = parseTaggedText(text);
      addOptimistic({
        id: `pending-${crypto.randomUUID()}`,
        createdAt: new Date(),
        source: "web",
        kind,
        rawText,
        editedAt: null,
        pending: true,
      });
      const result = await addEntryAction(text, isToday ? undefined : logDate);
      if (!result.ok) toast.error(result.error);
    });
  }

  return (
    <div className="space-y-6">
      <AddNoteForm onAdd={add} />
      {optimisticEntries.length > 0 ? (
        <section aria-labelledby="timeline-heading">
          <h2 id="timeline-heading" className="sr-only">
            Notes
          </h2>
          <ol className="divide-y">
            {optimisticEntries.map((entry) => (
              <EntryItem key={entry.id} entry={entry} timeZone={timeZone} />
            ))}
          </ol>
        </section>
      ) : (
        <EmptyState
          icon={NotebookPen}
          title={isToday ? "No notes yet today" : "No notes for this day"}
          description={
            isToday
              ? "Add one above, or send a quick message to your Telegram bot. Everything you capture today shows up here, ready for the evening summary."
              : "Forgot to log something? Add it above and it will be filed under this day."
          }
        />
      )}
    </div>
  );
}
