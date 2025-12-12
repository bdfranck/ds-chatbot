GoA Design System Chat

A simple web chat UI that answers questions using the Government of Alberta Design System MCP.

- MCP endpoint (default): `https://goa-design-system-mcp.up.railway.app/mcp`
- Server route: `POST /api/chat`

## Local dev

Run the development server:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Configuration

- `DS_MCP_URL` (optional): override the MCP endpoint.

### Optional: natural-language answers (LLM)

If you set `LLM_API_KEY`, the server will use an OpenAI-compatible chat-completions API to rewrite the MCP result into a more conversational answer. If the key is not set (or the LLM call fails), it falls back to the original MCP-to-Markdown formatting.

- `LLM_API_KEY` (optional): API key for your LLM provider.
- `LLM_BASE_URL` (optional): OpenAI-compatible base URL (default: `https://api.openai.com/v1`).
- `LLM_MODEL` (optional): model name (default: `gpt-4o-mini`).

Example:

```bash
DS_MCP_URL='https://goa-design-system-mcp.up.railway.app/mcp' npm run dev
```

LLM example:

```bash
LLM_API_KEY='...' \
LLM_BASE_URL='https://api.openai.com/v1' \
LLM_MODEL='gpt-4o-mini' \
npm run dev
```

## Smoke test (MCP only)

Verifies that `initialize`, `tools/list`, and `tools/call(search)` work against the configured MCP endpoint.

```bash
npm run mcp:smoke
```

## Notes

- The MCP server uses Streamable HTTP and responds with `text/event-stream`.
- The server sets `mcp-session-id`; this app keeps an in-memory session for reuse.
