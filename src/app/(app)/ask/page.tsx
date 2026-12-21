import type { Metadata } from "next";

import { AskPanel } from "@/components/ask/ask-panel";
import { isAiConfigured } from "@/server/ai/gemini";
import { requireUser } from "@/server/session";
import { listProjects } from "@/server/services/entries";

export const metadata: Metadata = { title: "Ask" };

export default async function AskPage({ searchParams }: PageProps<"/ask">) {
  await requireUser();
  const projects = await listProjects();
  const query = await searchParams;
  const project =
    typeof query.project === "string" && projects.some((p) => p.tag === query.project)
      ? query.project
      : "";

  return (
    <>
      <AskPanel
        key={project}
        initialProject={project}
        aiConfigured={isAiConfigured()}
        projects={projects.map((p) => p.tag)}
      />
    </>
  );
}
