import { Activity } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatLogDate } from "@/lib/dates";
import type { AiUsage } from "@/server/services/ai-usage";

const PURPOSE_LABELS: Record<string, string> = {
  daily_log: "Daily logs",
  standup: "Standups",
  weekly: "Weekly",
  monthly: "Monthly",
  review: "Reviews",
  ask: "Ask",
  rewrite: "Rewrites",
  transcribe: "Transcription",
};

const ERROR_LABELS: Record<string, string> = {
  rate_limited: "Rate limited",
  timeout: "Timed out",
  blocked: "Blocked",
  invalid_response: "Bad response",
  invalid_key: "API key rejected",
  api_error: "API error",
  not_configured: "Not set up",
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export function AiUsageCard({ usage }: { usage: AiUsage }) {
  const max = Math.max(1, ...usage.days.map((d) => d.success + d.error));
  const errorRate = usage.total ? Math.round((usage.errors / usage.total) * 100) : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity aria-hidden className="text-muted-foreground size-4" />
          AI usage
        </CardTitle>
        <CardDescription>
          Gemini requests in the last {usage.days.length} days. Only counts and timings are kept,
          never your text.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {usage.total === 0 ? (
          <p className="text-muted-foreground text-sm">No AI requests yet.</p>
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-3">
              <Stat label="Requests" value={String(usage.total)} />
              <Stat label="Failed" value={`${usage.errors} (${errorRate}%)`} />
              <Stat
                label="Avg time"
                value={usage.avgMs === null ? "–" : `${(usage.avgMs / 1000).toFixed(1)}s`}
              />
            </dl>

            <figure className="space-y-2">
              <figcaption className="text-muted-foreground text-xs">Requests per day</figcaption>
              <div className="flex h-24 items-end gap-1" aria-hidden>
                {usage.days.map((d) => (
                  <div
                    key={d.date}
                    className="flex h-full flex-1 flex-col justify-end"
                    title={`${d.date}: ${d.success} ok, ${d.error} failed`}
                  >
                    <div
                      className="bg-destructive/70 rounded-t-sm"
                      style={{ height: `${(d.error / max) * 100}%` }}
                    />
                    <div
                      className="bg-primary/70 rounded-t-sm"
                      style={{
                        height: `${(d.success / max) * 100}%`,
                        minHeight: d.success ? 2 : 0,
                      }}
                    />
                  </div>
                ))}
              </div>
              <div className="text-muted-foreground flex justify-between text-xs" aria-hidden>
                <span>{formatLogDate(usage.days[0].date, { month: "short", day: "numeric" })}</span>
                <span>Today</span>
              </div>
              {/* Same numbers for screen readers. */}
              <table className="sr-only">
                <caption>AI requests per day</caption>
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col">Succeeded</th>
                    <th scope="col">Failed</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.days.map((d) => (
                    <tr key={d.date}>
                      <th scope="row">{d.date}</th>
                      <td>{d.success}</td>
                      <td>{d.error}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </figure>

            {usage.byModel.length ? (
              <div className="text-sm">
                <h3 className="text-muted-foreground mb-1 text-xs font-medium">
                  By model (fallback chain)
                </h3>
                <table className="w-full">
                  <thead className="sr-only">
                    <tr>
                      <th scope="col">Model</th>
                      <th scope="col">Answered</th>
                      <th scope="col">Failed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.byModel.map((m) => (
                      <tr key={m.model}>
                        <th scope="row" className="py-0.5 text-left font-mono text-xs font-normal">
                          {m.model}
                        </th>
                        <td className="text-right tabular-nums">{m.success} ok</td>
                        <td className="text-muted-foreground w-24 text-right tabular-nums">
                          {m.error ? `${m.error} failed` : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            <div className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <h3 className="text-muted-foreground mb-1 text-xs font-medium">By feature</h3>
                <ul className="space-y-0.5">
                  {usage.byPurpose.map((p) => (
                    <li key={p.purpose} className="flex justify-between">
                      <span>{PURPOSE_LABELS[p.purpose] ?? p.purpose}</span>
                      <span className="tabular-nums">{p.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {usage.byError.length ? (
                <div>
                  <h3 className="text-muted-foreground mb-1 text-xs font-medium">Failures</h3>
                  <ul className="space-y-0.5">
                    {usage.byError.map((e) => (
                      <li key={e.code} className="flex justify-between">
                        <span>{ERROR_LABELS[e.code] ?? e.code}</span>
                        <span className="tabular-nums">{e.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
