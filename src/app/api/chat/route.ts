import { NextResponse } from "next/server";
import { mcpCallTool } from "@/lib/mcp";
import { getLlmConfigFromEnv, llmChatComplete } from "@/lib/llm";

type ChatRequest = {
  message: string;
};

type SearchResultItem = {
  id: string;
  type: string;
  name: string;
  summary?: string;
  score?: number;
};

type SearchToolResponse = {
  query: string;
  count: number;
  results: SearchResultItem[];
  tip?: string;
};

type GetToolResponse = Record<string, unknown> & {
  name?: string;
  category?: string;
  summary?: string;
  import?: string;
  basicUsage?: Record<string, string>;
  criticalNotes?: string[];
  commonMistakes?: Array<{ mistake: string; fix: string }>;
  relatedComponents?: string[];
  relatedExamples?: string[];
};

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, Math.max(0, maxLen - 1)).trimEnd() + "…";
}

function buildPromptContext(detail: GetToolResponse, related: SearchResultItem[]) {
  const usage = detail.basicUsage && typeof detail.basicUsage === "object" ? detail.basicUsage : undefined;
  const reactUsage = typeof usage?.react === "string" ? truncate(usage.react, 800) : undefined;
  const webUsage = typeof usage?.webComponent === "string" ? truncate(usage.webComponent, 800) : undefined;
  const angularUsage = typeof usage?.angular === "string" ? truncate(usage.angular, 800) : undefined;

  return {
    name: detail.name ?? null,
    category: detail.category ?? null,
    summary: typeof detail.summary === "string" ? truncate(detail.summary, 900) : null,
    import: typeof detail.import === "string" ? truncate(detail.import, 400) : null,
    usage: {
      react: reactUsage ?? null,
      webComponent: webUsage ?? null,
      angular: angularUsage ?? null,
    },
    criticalNotes: Array.isArray(detail.criticalNotes) ? detail.criticalNotes.slice(0, 8) : [],
    commonMistakes: Array.isArray(detail.commonMistakes) ? detail.commonMistakes.slice(0, 6) : [],
    relatedComponents: Array.isArray(detail.relatedComponents) ? detail.relatedComponents.slice(0, 10) : [],
    relatedExamples: Array.isArray(detail.relatedExamples) ? detail.relatedExamples.slice(0, 10) : [],
    otherResults: related.slice(0, 4).map((r) => ({ id: r.id, type: r.type, name: r.name })),
  };
}

async function maybeRewriteWithLlm(params: {
  question: string;
  detail: GetToolResponse;
  otherResults: SearchResultItem[];
  fallbackMarkdown: string;
}): Promise<{ answerMarkdown: string; llm: { enabled: boolean; used: boolean; error?: string } }> {
  const cfg = getLlmConfigFromEnv();
  if (!cfg) {
    return { answerMarkdown: params.fallbackMarkdown, llm: { enabled: false, used: false } };
  }

  const context = buildPromptContext(params.detail, params.otherResults);

  try {
    const content = await llmChatComplete(cfg, {
      temperature: 0.2,
      max_tokens: 500,
      messages: [
        {
          role: "system",
          content:
            "You are a helpful Government of Alberta Design System assistant. " +
            "Answer in natural, concise language. Use Markdown, but avoid big headings. " +
            "Prefer 1–2 short paragraphs plus a small bullet list when useful. " +
            "Only include code blocks if the user asks for code or implementation details. " +
            "Ground your answer ONLY in the provided CONTEXT; if something is missing, say so briefly.",
        },
        {
          role: "user",
          content:
            `QUESTION:\n${params.question}\n\nCONTEXT (JSON):\n${JSON.stringify(context, null, 2)}\n\n` +
            "Write a direct answer to the QUESTION. If you include 'Other relevant results', keep it to 1 line with up to 3 items.",
        },
      ],
    });

    return { answerMarkdown: content, llm: { enabled: true, used: true } };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.warn("LLM rewrite failed; using MCP fallback.", msg);
    return {
      answerMarkdown: params.fallbackMarkdown,
      llm: { enabled: true, used: false, error: truncate(msg, 300) },
    };
  }
}

function toMarkdown(detail: GetToolResponse, related: SearchResultItem[]): string {
  const title = detail.name ?? "Result";
  const summary = detail.summary ? `${detail.summary}` : "";

  const importLine = typeof detail.import === "string" ? detail.import : null;
  const usage = detail.basicUsage && typeof detail.basicUsage === "object" ? detail.basicUsage : undefined;

  const criticalNotes = Array.isArray(detail.criticalNotes) ? detail.criticalNotes : [];
  const commonMistakes = Array.isArray(detail.commonMistakes) ? detail.commonMistakes : [];

  const sections: string[] = [];
  sections.push(`# ${title}`);
  if (summary) sections.push(summary);

  if (importLine) {
    sections.push(`## Import`);
    sections.push("```ts\n" + importLine + "\n```");
  }

  if (usage) {
    const react = typeof usage.react === "string" ? usage.react : null;
    const web = typeof usage.webComponent === "string" ? usage.webComponent : null;
    const angular = typeof usage.angular === "string" ? usage.angular : null;

    sections.push(`## Basic usage`);
    if (react) sections.push("### React\n```tsx\n" + react + "\n```");
    if (web) sections.push("### Web component\n```html\n" + web + "\n```");
    if (angular) sections.push("### Angular\n```html\n" + angular + "\n```");
  }

  if (criticalNotes.length) {
    sections.push(`## Critical notes`);
    sections.push(criticalNotes.map((n) => `- ${n}`).join("\n"));
  }

  if (commonMistakes.length) {
    sections.push(`## Common mistakes`);
    sections.push(commonMistakes.map((m) => `- ${m.mistake} → ${m.fix}`).join("\n"));
  }

  if (related.length) {
    sections.push(`## Other relevant results`);
    sections.push(related.map((r) => `- ${r.name} (${r.type}) — id: \`${r.id}\``).join("\n"));
  }

  return sections.filter(Boolean).join("\n\n");
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<ChatRequest>;
    const message = typeof body.message === "string" ? body.message.trim() : "";

    if (!message) {
      return NextResponse.json({ error: "Missing 'message'" }, { status: 400 });
    }

    const search = await mcpCallTool<SearchToolResponse>("search", { query: message, limit: 5 });
    const results = Array.isArray(search.results) ? search.results : [];

    if (results.length === 0) {
      return NextResponse.json({
        answerMarkdown: `No matches found for: **${message}**. Try a different term (e.g., a component name like "button" or a pattern like "form wizard").`,
        results: [],
      });
    }

    const top = results[0];
    const detail = await mcpCallTool<GetToolResponse>("get", { id: top.id });

    const fallbackMarkdown = toMarkdown(detail, results.slice(1));
    const llmResult = await maybeRewriteWithLlm({
      question: message,
      detail,
      otherResults: results.slice(1),
      fallbackMarkdown,
    });

    const answerMarkdown = llmResult.answerMarkdown;

    return NextResponse.json({
      answerMarkdown,
      topMatch: top,
      results,
      llm: llmResult.llm,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
