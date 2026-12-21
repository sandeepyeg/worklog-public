"use client";

import { CalendarOff, Plus, X } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatLogDate } from "@/lib/dates";
import { addSkipDayAction, removeSkipDayAction } from "@/server/actions/settings";

type SkipDay = { date: string; reason: string | null };

export function SkipDaysCard({ days, today }: { days: SkipDay[]; today: string }) {
  const dateId = useId();
  const reasonId = useId();
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  function add() {
    startTransition(async () => {
      const result = await addSkipDayAction(date, reason || undefined);
      if (result.ok) {
        toast.success(`Off on ${formatLogDate(date)}`);
        setDate("");
        setReason("");
      } else {
        toast.error(result.error);
      }
    });
  }

  function remove(day: SkipDay) {
    startTransition(async () => {
      const result = await removeSkipDayAction(day.date);
      if (!result.ok) toast.error(result.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarOff aria-hidden className="text-muted-foreground size-4" />
          Days off
        </CardTitle>
        <CardDescription>
          No reminders or standups on these days. Add personal days here or remove holidays your
          workplace doesn’t observe. You can also tell the bot &ldquo;off tomorrow&rdquo;.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="grid gap-3 sm:grid-cols-[auto_1fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={dateId}>Date</Label>
            <Input
              id={dateId}
              type="date"
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              onInput={(e) => setDate(e.currentTarget.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={reasonId}>Reason (optional)</Label>
            <Input
              id={reasonId}
              value={reason}
              maxLength={200}
              placeholder="Vacation"
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={pending || !date}>
            <Plus aria-hidden />
            Add
          </Button>
        </form>
        {days.length ? (
          <ul
            className="max-h-96 divide-y overflow-y-auto rounded-lg border"
            aria-label="Upcoming days off"
          >
            {days.map((day) => (
              <li key={day.date} className="flex items-center gap-3 px-3 py-2 text-sm">
                <time dateTime={day.date} className="flex-1 font-medium">
                  {formatLogDate(day.date, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </time>
                {day.reason ? (
                  <span className="text-muted-foreground truncate">{day.reason}</span>
                ) : null}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${formatLogDate(day.date)}`}
                  onClick={() => remove(day)}
                  disabled={pending}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">No upcoming days off.</p>
        )}
      </CardContent>
    </Card>
  );
}
