"use client";

import { ArrowRight, Plus, ShieldCheck, X } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deletePrivacyTermAction, savePrivacyTermAction } from "@/server/actions/privacy";

type Term = { id: string; term: string; replacement: string };

export function PrivacyTermsCard({ terms }: { terms: Term[] }) {
  const termId = useId();
  const replacementId = useId();
  const [term, setTerm] = useState("");
  const [replacement, setReplacement] = useState("");
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await savePrivacyTermAction(term, replacement);
      if (result.ok) {
        toast.success(`"${term.trim()}" will be hidden from the AI`);
        setTerm("");
        setReplacement("");
      } else {
        toast.error(result.error);
      }
    });
  }

  function remove(item: Term) {
    startTransition(async () => {
      const result = await deletePrivacyTermAction(item.id);
      if (result.ok) toast.success(`Removed "${item.term}"`);
      else toast.error(result.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck aria-hidden className="text-muted-foreground size-4" />
          Privacy words
        </CardTitle>
        <CardDescription>
          Swapped out before anything is sent to the AI, and swapped back in what it writes. Pick
          distinctive replacements like &ldquo;Client A&rdquo;. Email addresses are always hidden.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {terms.length > 0 ? (
          <ul className="divide-y rounded-lg border" aria-label="Privacy words">
            {terms.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{item.term}</span>
                <ArrowRight
                  aria-label="becomes"
                  className="text-muted-foreground size-3.5 shrink-0"
                />
                <span className="text-muted-foreground min-w-0 flex-1 truncate">
                  {item.replacement}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${item.term}`}
                  onClick={() => remove(item)}
                  disabled={pending}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">No privacy words yet.</p>
        )}

        <form
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={termId}>Word or name</Label>
            <Input
              id={termId}
              value={term}
              maxLength={200}
              placeholder="Acme Corp"
              onChange={(event) => setTerm(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={replacementId}>Replace with</Label>
            <Input
              id={replacementId}
              value={replacement}
              maxLength={200}
              placeholder="Client A"
              onChange={(event) => setReplacement(event.target.value)}
            />
          </div>
          <Button type="submit" disabled={pending || !term.trim() || !replacement.trim()}>
            <Plus aria-hidden />
            Add
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
