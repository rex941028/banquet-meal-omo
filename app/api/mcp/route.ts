import { NextResponse } from 'next/server';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { apiAuthorized } from '@/lib/analytics/api-auth';
import { createMcpServer } from '@/lib/mcp/server';

export const dynamic = 'force-dynamic';

/**
 * 22.13: read-only MCP endpoint (Streamable HTTP, stateless, JSON responses).
 * `Authorization: Bearer $MCP_TOKEN`; no token configured means the endpoint is closed.
 * Connect steps: docs/mcp.md.
 */
async function handle(req: Request): Promise<Response> {
  if (!apiAuthorized(req.headers.get('authorization'), process.env.MCP_TOKEN?.trim())) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } });
  }
  const server = createMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    await server.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
