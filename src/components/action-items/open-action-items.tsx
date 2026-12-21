"use client";

import { AlarmClock, Check, Ellipsis, ListTodo, X } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  completeActionItemAction,
  dropActionItemAction,
  snoozeActionItemAction,
} from "@/server/actions/action-items";
import type { ActionResult } from "@/server/actions/entries";

export type OpenActionItem = {
  id: string;
  sourceEntryId?: string | null;
  createdAt?: Date;
  closed?: "done" | "dropped";
  text: string;
  from: string;
  /** e.g. "Due Fri, Oct 2" or "Overdue since Tue"; null when there's no due date. */
  due: string | null;
  overdue: boolean;
  /** e.g. "Next reminder Thu, Oct 8" (after a snooze or nudge); null otherwise. */
  snoozed: string | null;
};

export function OpenActionItems({
  items,
  embedded = false,
}: {
  items: OpenActionItem[];
  embedded?: boolean;
}) {
  const [visible, hide] = useOptimistic(items, (state, id: string) =>
    state.filter((i) => i.id !== id),
  );
  const [, startTransition] = useTransition();

  if (!visible.length) return null;

  function act(
    item: OpenActionItem,
    action: (id: string) => Promise<ActionResult>,
    done: string,
    { keep = false } = {},
  ) {
    startTransition(async () => {
      // Snoozed items stay in the list (they're still open), just labelled.
      if (!keep) hide(item.id);
      const result = await action(item.id);
      if (result.ok) toast.success(done);
      else toast.error(result.error);
    });
  }

  const Container = embedded ? "div" : Card;
  const Content = embedded ? "div" : CardContent;
  return (
    <Container>
      {!embedded ? (
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ListTodo aria-hidden className="text-muted-foreground size-4" />
            Open action items
          </CardTitle>
          <CardDescription>
            From your todo: notes. Add &ldquo;by friday&rdquo; to set a due date; the bot nudges you
            that morning.
          </CardDescription>
        </CardHeader>
      ) : null}
      <Content>
        <ul className="divide-y">
          {visible.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 space-y-1">
                <span className="block break-words">{item.text}</span>
                <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                  {item.due ? (
                    <Badge
                      variant="secondary"
                      className={cn(item.overdue && "bg-destructive/10 text-destructive")}
                    >
                      {item.due}
                    </Badge>
                  ) : null}
                  {item.snoozed ? <span>{item.snoozed}</span> : null}
                  <span>from {item.from}</span>
                </span>
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={!!item.closed}
                onClick={() => act(item, completeActionItemAction, "Marked done")}
                aria-label={`Mark done: ${item.text}`}
              >
                <Check aria-hidden />
                {item.closed === "dropped" ? "Dropped" : "Done"}
              </Button>
              {!item.closed ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`More actions for: ${item.text}`}
                      >
                        <Ellipsis aria-hidden />
                      </Button>
                    }
                  />
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem
                      onClick={() =>
                        act(item, snoozeActionItemAction, "Snoozed for a week", { keep: true })
                      }
                    >
                      <AlarmClock aria-hidden />
                      Snooze a week
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => act(item, dropActionItemAction, "Dropped")}
                    >
                      <X aria-hidden />
                      Drop (not needed)
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </li>
          ))}
        </ul>
      </Content>
    </Container>
  );
}
