const MCP_URL = process.env.DS_MCP_URL ?? "https://goa-design-system-mcp.up.railway.app/mcp";

let nextId = 1;

function parseSseFirstJson(text) {
  const dataLines = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim());

  if (dataLines.length === 0) return null;
  const joined = dataLines.join("\n");
  return JSON.parse(joined);
}

async function mcpPost(method, params, sessionId) {
  const res = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(sessionId ? { "mcp-session-id": sessionId } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });

  const text = await res.text();
  const parsed = parseSseFirstJson(text);
  const newSessionId = res.headers.get("mcp-session-id") ?? sessionId;
  return { res, parsed, sessionId: newSessionId };
}

(async () => {
  const init = await mcpPost("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "ds-chatbot-smoke", version: "0.1.0" },
  });

  if (!init.sessionId) {
    console.error("No mcp-session-id header returned.");
    process.exit(1);
  }

  const tools = await mcpPost("tools/list", {}, init.sessionId);
  const toolNames = tools.parsed?.result?.tools?.map((t) => t.name) ?? [];

  const search = await mcpPost(
    "tools/call",
    { name: "search", arguments: { query: "button", limit: 3 } },
    init.sessionId,
  );

  const contentText = search.parsed?.result?.content?.find((c) => c.type === "text")?.text;
  const searchJson = contentText ? JSON.parse(contentText) : null;
  const top = searchJson?.results?.[0];

  console.log(JSON.stringify({
    mcpUrl: MCP_URL,
    sessionId: init.sessionId,
    tools: toolNames,
    searchTop: top,
  }, null, 2));
})();
