export type McpTool = {
  name: string;
  description?: string;
  inputSchema?: unknown;
};

type JsonRpcRequest = {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params?: unknown;
};

type JsonRpcError = {
  code: number;
  message: string;
  data?: unknown;
};

type JsonRpcResponse<T> = {
  jsonrpc: "2.0";
  id: number | null;
  result?: T;
  error?: JsonRpcError;
};

type McpInitializeResult = {
  protocolVersion: string;
  capabilities?: unknown;
  serverInfo?: { name: string; version: string };
};

type McpToolsListResult = {
  tools: McpTool[];
};

type McpToolCallResult = {
  content?: Array<{ type: string; text?: string }>;
};

const MCP_URL = process.env.DS_MCP_URL ?? "https://goa-design-system-mcp.up.railway.app/mcp";

let cachedSessionId: string | undefined;
let nextId = 1;

function parseSseFirstJson(text: string): unknown {
  // Expect something like:
  // event: message\n\n
  // data: {...}\n
  // Some servers wrap long JSON across multiple `data:` lines.
  const dataLines = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim());

  if (dataLines.length === 0) return null;

  const joined = dataLines.join("\n");
  try {
    return JSON.parse(joined);
  } catch {
    // If parsing fails, still return the raw joined string to aid debugging.
    return joined;
  }
}

async function mcpPost(
  request: { method: string; params?: unknown; id?: number },
  sessionId?: string,
) {
  const id = request.id ?? nextId++;
  const body: JsonRpcRequest = { jsonrpc: "2.0", id, method: request.method, params: request.params };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(sessionId ? { "mcp-session-id": sessionId } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const newSessionId = res.headers.get("mcp-session-id") ?? sessionId;
    const text = await res.text();
    const parsed = parseSseFirstJson(text);

    return {
      httpStatus: res.status,
      sessionId: newSessionId ?? undefined,
      parsed,
      raw: text,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function ensureSession(): Promise<string> {
  if (cachedSessionId) return cachedSessionId;

  const init = await mcpPost({
    method: "initialize",
    params: {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "ds-chatbot", version: "0.1.0" },
    },
  });

  if (!init.sessionId) {
    throw new Error(
      `MCP initialize did not return mcp-session-id (http ${init.httpStatus}). Raw: ${init.raw.slice(0, 500)}`,
    );
  }

  const response = init.parsed as JsonRpcResponse<McpInitializeResult> | null;
  if (!response || typeof response !== "object") {
    throw new Error(`MCP initialize: invalid response. Raw: ${init.raw.slice(0, 500)}`);
  }
  if (response.error) {
    throw new Error(`MCP initialize failed: ${response.error.message}`);
  }

  cachedSessionId = init.sessionId;
  return cachedSessionId;
}

export async function mcpListTools(): Promise<McpTool[]> {
  const sessionId = await ensureSession();
  const res = await mcpPost({ method: "tools/list", params: {} }, sessionId);
  const response = res.parsed as JsonRpcResponse<McpToolsListResult> | null;

  if (!response || typeof response !== "object") {
    throw new Error(`MCP tools/list: invalid response. Raw: ${res.raw.slice(0, 500)}`);
  }
  if (response.error) {
    throw new Error(`MCP tools/list error: ${response.error.message}`);
  }

  return response.result?.tools ?? [];
}

export async function mcpCallTool<T = unknown>(name: string, args: Record<string, unknown>): Promise<T> {
  const sessionId = await ensureSession();
  const res = await mcpPost(
    {
      method: "tools/call",
      params: { name, arguments: args },
    },
    sessionId,
  );

  const response = res.parsed as JsonRpcResponse<McpToolCallResult> | null;
  if (!response || typeof response !== "object") {
    throw new Error(`MCP tools/call: invalid response. Raw: ${res.raw.slice(0, 500)}`);
  }
  if (response.error) {
    throw new Error(`MCP tools/call error: ${response.error.message}`);
  }

  const content = response.result?.content ?? [];
  const firstText = content.find((c) => c.type === "text" && typeof c.text === "string")?.text;

  if (!firstText) return response.result as unknown as T;

  try {
    return JSON.parse(firstText) as T;
  } catch {
    // Some tools may return plain text; return as-is.
    return firstText as unknown as T;
  }
}
