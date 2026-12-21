import type { Metadata } from "next";

import { McpConnectionsCard } from "@/components/settings/mcp-connections-card";
import { env } from "@/lib/env";
import { listMcpTokens } from "@/server/services/mcp-tokens";
import { AiUsageCard } from "@/components/settings/ai-usage-card";
import { ExportCard } from "@/components/settings/export-card";
import { PrivacyTermsCard } from "@/components/settings/privacy-terms-card";
import { SettingsForm } from "@/components/settings/settings-form";
import { SkipDaysCard } from "@/components/settings/skip-days-card";
import { todayLogDate } from "@/lib/dates";
import { requireUser } from "@/server/session";
import { getAiUsage } from "@/server/services/ai-usage";
import { listPrivacyTerms } from "@/server/services/privacy-terms";
import { getSettings } from "@/server/services/settings";
import { listSkipDays } from "@/server/services/skip-days";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const [s, terms] = await Promise.all([getSettings(), listPrivacyTerms()]);
  const today = todayLogDate(s.timezone);
  const [skipDays, usage, connections] = await Promise.all([
    listSkipDays(today),
    getAiUsage(s.timezone),
    listMcpTokens(user.id),
  ]);

  return (
    <>
      <SettingsForm
        daysOff={<SkipDaysCard days={skipDays} today={today} />}
        privacy={<PrivacyTermsCard terms={terms} />}
        usage={<AiUsageCard usage={usage} />}
        data={<ExportCard />}
        connections={
          <McpConnectionsCard
            connections={connections}
            endpoint={new URL("/api/mcp", env.mcp().AUTH_URL).href}
          />
        }
        initial={{
          timezone: s.timezone,
          reminderTime: s.reminderTime,
          standupTime: s.standupTime,
          weeklyReportDay: s.weeklyReportDay,
          weeklyReportTime: s.weeklyReportTime,
          monthlyReportTime: s.monthlyReportTime,
          skipWeekends: s.skipWeekends,
          writingStyle: s.writingStyle,
          outputLanguage: s.outputLanguage,
        }}
      />
    </>
  );
}
