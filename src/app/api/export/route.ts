import { buildExport } from "@/server/export/export";
import { getSessionUser } from "@/server/session";

// GET /api/export: a .zip of Markdown files with everything in the log.
export async function GET() {
  // Route handlers answer 401 instead of redirecting.
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });

  const { filename, zip } = await buildExport();
  return new Response(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
