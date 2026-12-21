"use client";

import { WandSparkles } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { STYLE_PRESETS, type StylePreset } from "@/lib/styles";
import type { ActionResult } from "@/server/actions/entries";

/** "Shorter / More formal / For my manager" for any AI-written text. */
export function RewriteMenu({
  onRewrite,
  disabled,
}: {
  onRewrite: (preset: StylePreset) => Promise<ActionResult>;
  disabled?: boolean;
}) {
  const [pending, startTransition] = useTransition();

  function rewrite(preset: StylePreset) {
    startTransition(async () => {
      const result = await onRewrite(preset);
      if (result.ok) toast.success(`Rewritten: ${STYLE_PRESETS[preset].label.toLowerCase()}`);
      else toast.error(result.error);
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" disabled={disabled || pending}>
            <WandSparkles aria-hidden className={pending ? "animate-pulse" : undefined} />
            {pending ? "Rewriting…" : "Rewrite"}
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Rewrite it</DropdownMenuLabel>
          {(Object.keys(STYLE_PRESETS) as StylePreset[]).map((preset) => (
            <DropdownMenuItem key={preset} onClick={() => rewrite(preset)}>
              {STYLE_PRESETS[preset].label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
