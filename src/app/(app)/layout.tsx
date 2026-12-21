import { cookies } from "next/headers";

import { AppCommands } from "@/components/app-commands";
import { AppSidebar } from "@/components/app-sidebar";
import { PageContent } from "@/components/page-content";
import { SiteHeader } from "@/components/site-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { formatLogDate, todayLogDate } from "@/lib/dates";
import { requireUser } from "@/server/session";
import { listProjects } from "@/server/services/entries";
import { getSettings } from "@/server/services/settings";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  // Remember whether the sidebar was collapsed (cookie set by the sidebar component).
  const defaultOpen = (await cookies()).get("sidebar_state")?.value !== "false";
  const [{ timezone }, projects] = await Promise.all([getSettings(), listProjects()]);

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <a
        href="#content"
        className="bg-background focus:ring-ring sr-only z-50 rounded-md px-3 py-2 text-sm font-medium shadow focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:ring-2"
      >
        Skip to content
      </a>
      <AppSidebar user={user} />
      <SidebarInset>
        <SiteHeader
          today={todayLogDate(timezone)}
          dateLabel={formatLogDate(todayLogDate(timezone))}
        />
        <PageContent>{children}</PageContent>
      </SidebarInset>
      <AppCommands
        today={todayLogDate(timezone)}
        projects={projects.slice(0, 30).map((p) => p.tag)}
      />
    </SidebarProvider>
  );
}
