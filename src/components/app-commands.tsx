"use client";

import {
  CalendarDays,
  FileText,
  FolderArchive,
  Hash,
  Keyboard,
  LogOut,
  MessageSquareText,
  Monitor,
  Moon,
  NotebookPen,
  Plus,
  Settings,
  Sun,
} from "lucide-react";
import { useTheme } from "next-themes";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { addDays, formatLogDate } from "@/lib/dates";
import { OPEN_PALETTE_EVENT, requestFocus } from "@/lib/focus-intent";
import { signOutAction } from "@/server/actions/auth";

// ⌘K command palette, single-key shortcuts, and the "?" help sheet.

const PAGES = [
  { key: "t", label: "Today", href: "/today", icon: NotebookPen },
  { key: "r", label: "Reports", href: "/reports", icon: FileText },
  { key: "s", label: "Settings", href: "/settings", icon: Settings },
] as const;

export const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["⌘", "K"], label: "Command palette (Ctrl+K on Windows/Linux)" },
  { keys: ["n"], label: "New note" },
  { keys: ["/"], label: "Search or ask your log" },
  ...PAGES.map((p) => ({ keys: ["g", p.key], label: `Go to ${p.label}` })),
  { keys: ["⌘", "Enter"], label: "Save the note or edit you're typing" },
  { keys: ["Esc"], label: "Cancel an edit or close a dialog" },
  { keys: ["?"], label: "Show these shortcuts" },
];

/** A file download, not a page: click a link so the browser saves it. */
function downloadExport() {
  const link = document.createElement("a");
  link.href = "/api/export";
  link.download = "";
  link.click();
}

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="flex gap-1">
      {keys.map((k) => (
        <kbd
          key={k}
          className="bg-muted min-w-6 rounded border px-1.5 py-0.5 text-center font-sans text-xs"
        >
          {k}
        </kbd>
      ))}
    </span>
  );
}

export function AppCommands({ today, projects }: { today: string; projects: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const { setTheme } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const goPrefix = useRef<number | null>(null);

  const newNote = useCallback(() => {
    requestFocus("new-note");
    // Day pages have their own add-note box; everywhere else, go to Today.
    if (pathname !== "/today" && !pathname.startsWith("/history/")) router.push("/today");
  }, [pathname, router]);

  const ask = useCallback(() => {
    requestFocus("new-note");
    if (pathname !== "/today") router.push("/today");
  }, [pathname, router]);

  useEffect(() => {
    const onOpen = () => setPaletteOpen(true);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);

    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      if (document.querySelector("[role=dialog]")) return; // a dialog or menu has focus

      if (goPrefix.current !== null) {
        const page = PAGES.find((p) => p.key === event.key.toLowerCase());
        window.clearTimeout(goPrefix.current);
        goPrefix.current = null;
        if (page) {
          event.preventDefault();
          router.push(page.href);
        }
        return;
      }

      if (event.key === "g") {
        goPrefix.current = window.setTimeout(() => (goPrefix.current = null), 1200);
      } else if (event.key === "n") {
        event.preventDefault();
        newNote();
      } else if (event.key === "/") {
        event.preventDefault();
        ask();
      } else if (event.key === "?") {
        event.preventDefault();
        setHelpOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
      document.removeEventListener("keydown", onKey);
    };
  }, [router, newNote, ask]);

  function run(action: () => void) {
    setPaletteOpen(false);
    action();
  }

  const recentDays = Array.from({ length: 7 }, (_, i) => addDays(today, -i - 1));

  return (
    <>
      <Dialog open={paletteOpen} onOpenChange={setPaletteOpen}>
        <DialogContent
          className="top-1/4 translate-y-0 overflow-hidden p-0 sm:max-w-lg"
          showCloseButton={false}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Command palette</DialogTitle>
            <DialogDescription>Go to a page, open a day, or run an action.</DialogDescription>
          </DialogHeader>
          <Command loop>
            <CommandInput placeholder="Type a command or search…" />
            <CommandList>
              <CommandEmpty>No matches.</CommandEmpty>
              <CommandGroup heading="Actions">
                <CommandItem onSelect={() => run(newNote)}>
                  <Plus aria-hidden />
                  New note
                  <CommandShortcut>N</CommandShortcut>
                </CommandItem>
                <CommandItem onSelect={() => run(ask)}>
                  <MessageSquareText aria-hidden />
                  Search or ask your log
                  <CommandShortcut>/</CommandShortcut>
                </CommandItem>
                <CommandItem onSelect={() => run(() => setHelpOpen(true))}>
                  <Keyboard aria-hidden />
                  Keyboard shortcuts
                  <CommandShortcut>?</CommandShortcut>
                </CommandItem>
                <CommandItem onSelect={() => run(downloadExport)}>
                  <FolderArchive aria-hidden />
                  Export everything (.zip)
                </CommandItem>
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup heading="Go to">
                {PAGES.map((page) => (
                  <CommandItem key={page.href} onSelect={() => run(() => router.push(page.href))}>
                    <page.icon aria-hidden />
                    {page.label}
                    <CommandShortcut>G {page.key.toUpperCase()}</CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup heading="Recent days">
                {recentDays.map((day) => (
                  <CommandItem
                    key={day}
                    value={`day ${day} ${formatLogDate(day)}`}
                    onSelect={() => run(() => router.push(`/today?date=${day}`))}
                  >
                    <CalendarDays aria-hidden />
                    {formatLogDate(day, { weekday: "long", month: "short", day: "numeric" })}
                  </CommandItem>
                ))}
              </CommandGroup>
              {projects.length ? (
                <>
                  <CommandSeparator />
                  <CommandGroup heading="Projects">
                    {projects.map((tag) => (
                      <CommandItem
                        key={tag}
                        value={`project #${tag}`}
                        onSelect={() =>
                          run(() => router.push(`/ask?project=${encodeURIComponent(tag)}`))
                        }
                      >
                        <Hash aria-hidden />
                        {tag}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </>
              ) : null}
              <CommandSeparator />
              <CommandGroup heading="Theme">
                <CommandItem onSelect={() => run(() => setTheme("light"))}>
                  <Sun aria-hidden />
                  Light theme
                </CommandItem>
                <CommandItem onSelect={() => run(() => setTheme("dark"))}>
                  <Moon aria-hidden />
                  Dark theme
                </CommandItem>
                <CommandItem onSelect={() => run(() => setTheme("system"))}>
                  <Monitor aria-hidden />
                  System theme
                </CommandItem>
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup heading="Account">
                <CommandItem onSelect={() => run(() => void signOutAction())}>
                  <LogOut aria-hidden />
                  Sign out
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>
              Single keys work when you aren&apos;t typing in a field.
            </DialogDescription>
          </DialogHeader>
          <dl className="divide-y text-sm">
            {SHORTCUTS.map((s) => (
              <div key={s.label} className="flex items-center justify-between gap-4 py-2">
                <dt>{s.label}</dt>
                <dd>
                  <Keys keys={s.keys} />
                </dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </>
  );
}
