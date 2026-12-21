"use client";

import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { openCommandPalette } from "@/lib/focus-intent";

export function CommandButton() {
  return (
    <Button
      variant="outline"
      onClick={openCommandPalette}
      className="text-muted-foreground h-8 w-8 gap-2 p-0 sm:w-56 sm:justify-start sm:px-3"
      aria-label="Search"
      aria-keyshortcuts="Meta+K Control+K"
    >
      <Search aria-hidden />
      <span className="hidden flex-1 text-left sm:inline">Search…</span>
      <kbd className="bg-muted hidden rounded border px-1.5 font-sans text-[0.7rem] sm:inline">
        ⌘K
      </kbd>
    </Button>
  );
}
