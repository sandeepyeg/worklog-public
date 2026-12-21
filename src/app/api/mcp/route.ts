import { handleMcpHttp } from "@/mcp/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// This integration route authenticates every request with a revocable owner
// token instead of the browser session used by the rest of the web app.
export const POST = handleMcpHttp;
export const GET = handleMcpHttp;
export const DELETE = handleMcpHttp;
export const OPTIONS = handleMcpHttp;
export const HEAD = handleMcpHttp;
