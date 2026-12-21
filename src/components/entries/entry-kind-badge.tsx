import { ListTodo, Trophy, Users, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { EntryKind } from "@/lib/tags";

const KINDS: Partial<Record<EntryKind, { label: string; icon: LucideIcon; className: string }>> = {
  meeting: {
    label: "Meeting",
    icon: Users,
    className: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  todo: {
    label: "To-do",
    icon: ListTodo,
    className: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  win: {
    label: "Win",
    icon: Trophy,
    className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
};

/** Badge for tagged entries; plain notes get none. */
export function EntryKindBadge({ kind }: { kind: EntryKind }) {
  const config = KINDS[kind];
  if (!config) return null;
  const Icon = config.icon;
  return (
    <Badge variant="secondary" className={config.className}>
      <Icon aria-hidden />
      {config.label}
    </Badge>
  );
}
