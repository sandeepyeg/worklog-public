import "server-only";

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { env } from "@/lib/env";
import { authenticateMcp } from "@/server/services/mcp-tokens";
import { createWorklogMcpServer } from "./server";

const json = (status: number, message: string, headers?: HeadersInit) =>
  Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );

export async function handleMcpHttp(request: Request): Promise<Response> {
  let server: ReturnType<typeof createWorklogMcpServer> | undefined;
  try {
    const origin = new URL(env.mcp().AUTH_URL).origin;
    // Native clients normally omit Origin. If present it must match the fixed
    // app origin. No cookies, wildcard CORS, or caller-supplied forwarded host.
    if (request.headers.has("origin") && request.headers.get("origin") !== origin)
      return json(403, "Origin not allowed");
    if (request.headers.get("host") !== new URL(origin).host) return json(403, "Host not allowed");
    const auth = await authenticateMcp(request.headers);
    if (auth.status === "unauthorized")
      return json(401, "A valid Worklog MCP token is required", {
        "WWW-Authenticate": 'Bearer realm="worklog-mcp"',
      });
    if (auth.status === "limited")
      return json(429, "Too many MCP requests. Try again later.", { "Retry-After": "900" });
    if (request.method !== "POST")
      return json(405, "Use POST for this stateless MCP endpoint", { Allow: "POST" });
    // Fresh stateless transports keep clients isolated and tolerate process
    // restarts. JSON responses avoid long-lived streams through the tunnel.
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      maxRequestBodySize: 256 * 1024,
    });
    server = createWorklogMcpServer({ access: auth.access });
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    // No SQL, bearer token, request body, or journal content in errors or logs.
    return json(503, "Worklog MCP is temporarily unavailable");
  } finally {
    await server?.close().catch(() => {});
  }
}
