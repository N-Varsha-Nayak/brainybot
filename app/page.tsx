"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

type Role = "user" | "assistant";

type ChatMessage = {
  role: Role;
  content: string;
};

const initialMessages: ChatMessage[] = [
  {
    role: "assistant",
    content: "Hi. I am your Hugging Face assistant. Ask me anything.",
  },
];

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [prompt, setPrompt] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({
      top: listRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, isLoading]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = prompt.trim();
    if (!value || isLoading) {
      return;
    }

    setError(null);
    setPrompt("");
    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: value }];
    setMessages(nextMessages);
    setIsLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages }),
      });

      const data = (await response.json()) as { text?: string; error?: string };
      const assistantText = data.text?.trim();
      if (!response.ok || !assistantText) {
        throw new Error(data.error ?? "Request failed");
      }

      setMessages((current) => [...current, { role: "assistant", content: assistantText }]);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Unknown error";
      setError(message);
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: `Error: ${message}. Check HF_SPACE_URL (or HF_API_KEY and HF_MODEL) in your .env.local.`,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  }

  function resetChat() {
    setMessages(initialMessages);
    setPrompt("");
    setError(null);
    setIsLoading(false);
  }

  return (
    <main className="chat-shell">
      <aside className="chat-sidebar">
        <button className="new-chat-btn" onClick={resetChat} type="button">
          + New chat
        </button>
        <p className="sidebar-caption">Hugging Face model</p>
      </aside>

      <section className="chat-main">
        <header className="chat-header">BrainyBot</header>

        <div className="chat-list" ref={listRef}>
          {messages.map((message, index) => (
            <article
              className={message.role === "assistant" ? "chat-row assistant-row" : "chat-row user-row"}
              key={`${message.role}-${index}-${message.content.length}`}
            >
              <div className="chat-avatar">{message.role === "assistant" ? "AI" : "You"}</div>
              <p className="chat-bubble">{message.content}</p>
            </article>
          ))}

          {isLoading ? (
            <article className="chat-row assistant-row">
              <div className="chat-avatar">AI</div>
              <p className="chat-bubble">Thinking...</p>
            </article>
          ) : null}
        </div>

        {error ? <p className="error-banner">{error}</p> : null}

        <form className="chat-input-wrap" onSubmit={handleSubmit}>
          <input
            aria-label="Message input"
            className="chat-input"
            disabled={isLoading}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Message BrainyBot..."
            value={prompt}
          />
          <button className="send-btn" disabled={isLoading || !prompt.trim()} type="submit">
            Send
          </button>
        </form>
      </section>
    </main>
  );
}
