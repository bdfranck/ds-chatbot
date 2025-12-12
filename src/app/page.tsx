"use client";

import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { GoabButton, GoabContainer, GoabFormItem, GoabTextArea } from "@abgov/react-components";

type ChatTurn =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string };

type LlmInfo = { enabled: boolean; used: boolean; error?: string };

export default function Home() {
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [llmInfo, setLlmInfo] = useState<LlmInfo | null>(null);
  const canSend = useMemo(() => input.trim().length > 0 && !isLoading, [input, isLoading]);

  async function send() {
    const message = input.trim();
    if (!message || isLoading) return;

    setInput("");
    setTurns((prev) => [...prev, { role: "user", content: message }]);
    setIsLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message }),
      });

      const data = (await res.json()) as { answerMarkdown?: string; error?: string; llm?: LlmInfo };
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }

      setLlmInfo(data.llm ?? null);

      setTurns((prev) => [...prev, { role: "assistant", content: data.answerMarkdown ?? "" }]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      setTurns((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Sorry — I couldn't reach the Design System MCP.\n\n**Error:** ${msg}`,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  }


  const llmLabel = useMemo(() => {
    if (!llmInfo) return null;
    if (!llmInfo.enabled) return "off";
    if (llmInfo.used) return "on";
    if (llmInfo.error) return `error: ${llmInfo.error}`;
    return "enabled (not used)";
  }, [llmInfo]);
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[768px] flex-col gap-4 p-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">GoA Design System Chat</h1>
        <p className="text-sm text-gray-600">
          Ask about components, patterns, concepts, and examples. Answers come from the Government of Alberta Design
          System MCP.
        </p>
      </header>

      {turns.length === 0 && !isLoading ? (
        <div className="text-sm text-gray-600">
          Try: <span className="font-mono">button</span>, <span className="font-mono">form wizard</span>,{" "}
          <span className="font-mono">file upload</span>
        </div>
      ) : null}

      {turns.length > 0 || isLoading ? (
        <div className="flex flex-1">
          <GoabContainer type="non-interactive" padding="compact" width="full">
            <div className="flex flex-1 flex-col gap-3">
              {turns.map((t, idx) => (
                <div key={idx} className="flex flex-col gap-1">
                  <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t.role}</div>
                  {t.role === "assistant" ? (
                    <div className="max-w-none text-sm">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          code({ className, children, ...props }) {
                            const isBlock = typeof className === "string" && className.includes("language-");
                            return (
                              <code
                                className={
                                  isBlock
                                    ? "block overflow-x-auto rounded bg-gray-50 p-2 text-sm"
                                    : "rounded bg-gray-50 px-1 py-0.5"
                                }
                                {...props}
                              >
                                {children}
                              </code>
                            );
                          },
                        }}
                      >
                        {t.content}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap text-sm">{t.content}</div>
                  )}
                </div>
              ))}

              {isLoading ? <div className="text-sm text-gray-600">Looking up the Design System…</div> : null}
            </div>
          </GoabContainer>
        </div>
      ) : null}

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <GoabFormItem label="Question">
          <GoabTextArea
            name="message"
            value={input}
            onChange={(detail) => setInput(detail.value)}
            placeholder="Ask a question (e.g., When should I use a button vs a link?)"
            rows={4}
            width="100%"
            disabled={isLoading}
            ariaLabel="Ask a question"
          />
        </GoabFormItem>
        <div className="flex items-center gap-2">
          <GoabButton type="primary" disabled={!canSend} onClick={() => void send()}>
            Send
          </GoabButton>
          <div className="text-xs text-gray-600">MCP: {process.env.NEXT_PUBLIC_DS_MCP_URL ?? "default"}</div>
          {llmLabel ? <div className="text-xs text-gray-600">LLM: {llmLabel}</div> : null}
        </div>
      </form>
    </main>
  );
}
