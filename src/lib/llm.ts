import "server-only";

type ChatRole = "system" | "user" | "assistant";

type ChatMessage = {
  role: ChatRole;
  content: string;
};

type ChatCompletionsRequest = {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
};

type ChatCompletionsResponse = {
  choices?: Array<{
    message?: { content?: string };
  }>;
};

export type LlmConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
};

export function getLlmConfigFromEnv(): LlmConfig | null {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) return null;

  const baseUrl = (process.env.LLM_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.LLM_MODEL ?? "gpt-4o-mini";

  return { apiKey, baseUrl, model };
}

export async function llmChatComplete(
  cfg: LlmConfig,
  req: Omit<ChatCompletionsRequest, "model"> & { model?: string },
): Promise<string> {
  const url = `${cfg.baseUrl}/chat/completions`;
  const body: ChatCompletionsRequest = {
    model: req.model ?? cfg.model,
    messages: req.messages,
    temperature: req.temperature,
    max_tokens: req.max_tokens,
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`LLM request failed (${res.status}): ${text.slice(0, 500)}`);
  }

  const json = (await res.json()) as ChatCompletionsResponse;
  const content = json.choices?.[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error("LLM response missing message content");
  }

  return content.trim();
}
