"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { formatLogDate, isLogDate } from "@/lib/dates";

function localDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function WorkspaceDatePicker({ today }: { today: string }) {
  const router = useRouter();
  const query = useSearchParams().get("date");
  const selected = query && isLogDate(query) && query <= today ? query : today;
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  function navigate(date: string) {
    setOpen(false);
    startTransition(() => router.push(date === today ? "/today" : `/today?date=${date}`));
  }
  return (
    <div className="flex items-center gap-2" aria-busy={pending || undefined}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button variant="outline" size="sm" disabled={pending} aria-label="Choose log date" />
          }
        >
          <CalendarDays aria-hidden />
          <span>
            {formatLogDate(selected, { month: "short", day: "numeric", year: "numeric" })}
          </span>
          <ChevronDown aria-hidden className="hidden sm:block" />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-2">
          <PopoverTitle className="sr-only">Choose log date</PopoverTitle>
          <Calendar
            mode="single"
            required
            selected={localDate(selected)}
            defaultMonth={localDate(selected)}
            captionLayout="dropdown"
            today={localDate(today)}
            endMonth={localDate(today)}
            disabled={{ after: localDate(today) }}
            onSelect={(date) => {
              const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
              navigate(value);
            }}
          />
        </PopoverContent>
      </Popover>
      <Button
        variant="secondary"
        size="sm"
        disabled={pending || selected === today}
        onClick={() => navigate(today)}
      >
        Today
      </Button>
    </div>
  );
}
