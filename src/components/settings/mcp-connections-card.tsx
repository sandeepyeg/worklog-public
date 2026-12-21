"use client";

import { Copy, KeyRound, LoaderCircle, Plus, Unplug } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { createMcpTokenAction, revokeMcpTokenAction } from "@/server/actions/mcp";
import type { McpConnection, McpTokenInput } from "@/server/services/mcp-tokens";

export function McpConnectionsCard({
  connections,
  endpoint,
}: {
  connections: McpConnection[];
  endpoint: string;
}) {
  const nameId = useId();
  const accessId = useId();
  const urlId = useId();
  const tokenId = useId();
  const [name, setName] = useState("");
  const [access, setAccess] = useState<McpTokenInput["access"]>("capture");
  const [secret, setSecret] = useState<string | null>(null);
  const [newConnectionId, setNewConnectionId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Could not copy. Check clipboard permissions.");
    }
  }
  function create() {
    startTransition(async () => {
      try {
        const result = await createMcpTokenAction({ name, access });
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setSecret(result.token);
        setNewConnectionId(result.connection.id);
        setName("");
        toast.success("Connection created. Copy the token before leaving this page.");
      } catch {
        toast.error("Could not create the connection. Try again.");
      }
    });
  }
  function revoke(id: string) {
    startTransition(async () => {
      try {
        const result = await revokeMcpTokenAction(id);
        if (result.ok) {
          if (id === newConnectionId) setSecret(null);
          toast.success("Connection revoked");
        } else toast.error(result.error);
      } catch {
        toast.error("Could not revoke the connection. Try again.");
      }
    });
  }
  const snippet = `[mcp_servers.worklog]\nurl = ${JSON.stringify(endpoint)}\nhttp_headers = { Authorization = "Bearer YOUR_TOKEN" }\ntool_timeout_sec = 180`;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound aria-hidden className="size-4" />
          AI tool connections
        </CardTitle>
        <CardDescription>
          Connect Codex from any computer over HTTPS. Each device gets its own revocable token.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor={urlId}>MCP server URL</Label>
          <div className="flex gap-2">
            <Input id={urlId} readOnly value={endpoint} />
            <Button
              variant="outline"
              size="icon"
              aria-label="Copy MCP server URL"
              onClick={() => copy(endpoint, "Server URL")}
            >
              <Copy aria-hidden />
            </Button>
          </div>
        </div>
        {secret ? (
          <section aria-label="New connection token" className="space-y-3 rounded-lg border p-4">
            <p role="status" className="text-sm font-medium">
              Your token is ready
            </p>
            <p className="text-muted-foreground text-sm">
              Shown once. Save it in your AI tool before dismissing. If you lose it, revoke this
              connection and create another.
            </p>
            <Label htmlFor={tokenId}>Access token</Label>
            <div className="flex gap-2">
              <Input id={tokenId} type="password" readOnly value={secret} autoComplete="off" />
              <Button variant="outline" onClick={() => copy(secret, "Token")}>
                <Copy aria-hidden />
                Copy token
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => copy(snippet.replace("YOUR_TOKEN", secret), "Codex configuration")}
              >
                <Copy aria-hidden />
                Copy Codex configuration
              </Button>
              <Button variant="ghost" onClick={() => setSecret(null)}>
                I&apos;ve saved it
              </Button>
            </div>
          </section>
        ) : null}
        <form
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            create();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={nameId}>Connection name</Label>
            <Input
              id={nameId}
              value={name}
              maxLength={64}
              placeholder="Office Codex"
              onChange={(event) => setName(event.target.value)}
              disabled={pending || !!secret}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={accessId}>Access</Label>
            <NativeSelect
              id={accessId}
              value={access}
              onChange={(event) => setAccess(event.target.value as McpTokenInput["access"])}
              disabled={pending || !!secret}
              className="w-full"
            >
              <NativeSelectOption value="capture">Add entries only</NativeSelectOption>
              <NativeSelectOption value="full">Full Worklog access</NativeSelectOption>
            </NativeSelect>
          </div>
          <Button type="submit" disabled={pending || !name.trim() || !!secret}>
            {pending ? <LoaderCircle aria-hidden className="animate-spin" /> : <Plus aria-hidden />}
            Create token
          </Button>
        </form>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Connect Codex</h3>
          <p className="text-muted-foreground text-sm">
            Add the server URL in Codex&apos;s MCP settings. Set the Authorization header to{" "}
            <code>Bearer YOUR_TOKEN</code>. Or paste the copied configuration into your personal{" "}
            <code>~/.codex/config.toml</code>, then restart Codex. Keep the token in your personal
            configuration. Replace an existing worklog block instead of adding a duplicate.
          </p>
          <pre className="bg-muted overflow-x-auto rounded-lg p-3 text-xs">
            <code>{snippet}</code>
          </pre>
          <p className="text-muted-foreground text-sm">
            Add-only connections can log notes, meetings, achievements, and to-dos. Full access can
            also read and manage entries, tasks, daily summaries, reports, search, projects,
            schedules, days off, privacy rules, and AI usage when you ask. Read tools share the
            requested journal content with the connected AI.
          </p>
        </div>
        {connections.length ? (
          <ul aria-label="AI tool connections" className="divide-y rounded-lg border">
            {connections.map((connection) => (
              <li
                key={connection.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium break-words">{connection.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {connection.access === "capture" ? "Add entries only" : "Full Worklog access"} ·{" "}
                    {connection.revokedAt
                      ? "Revoked"
                      : connection.lastUsedAt
                        ? `Last used ${new Date(connection.lastUsedAt).toISOString().slice(0, 10)} UTC`
                        : "Not used yet"}
                  </p>
                </div>
                {!connection.revokedAt ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    aria-label={`Revoke ${connection.name}`}
                    onClick={() => revoke(connection.id)}
                  >
                    <Unplug aria-hidden />
                    Revoke
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
            No HTTPS connections yet. Create one for your first AI tool.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
