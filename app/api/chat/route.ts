import { NextRequest, NextResponse } from "next/server";

type Role = "user" | "assistant";

type ChatMessage = {
  role: Role;
  content: string;
};

type RequestBody = {
  messages?: ChatMessage[];
};

function buildPrompt(messages: ChatMessage[]): string {
  const formatted = messages
    .map((message) => `${message.role === "user" ? "User" : "Assistant"}: ${message.content}`)
    .join("\n");
  return `${formatted}\nAssistant:`;
}

export async function POST(request: NextRequest) {
  const token = process.env.HF_API_KEY;
  const model = process.env.HF_MODEL;

  if (!token || !model) {
    return NextResponse.json(
      { error: "Server is missing HF_API_KEY or HF_MODEL environment variables." },
      { status: 500 },
    );
  }

  let body: RequestBody;

  try {
    body = (await request.json()) as RequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const messages = body.messages;
  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json({ error: "messages must be a non-empty array." }, { status: 400 });
  }

  try {
    const response = await fetch(`https://api-inference.huggingface.co/models/${model}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: buildPrompt(messages),
        parameters: {
          max_new_tokens: 320,
          temperature: 0.7,
          return_full_text: false,
        },
      }),
      cache: "no-store",
    });

    const payload = (await response.json()) as
      | { error?: string; generated_text?: string }[]
      | { error?: string };

    if (!response.ok) {
      const errorMessage = Array.isArray(payload)
        ? "Hugging Face API error."
        : payload.error ?? "Hugging Face API error.";
      return NextResponse.json({ error: errorMessage }, { status: response.status });
    }

    const generated = Array.isArray(payload) ? payload[0]?.generated_text ?? "" : "";
    if (!generated.trim()) {
      return NextResponse.json({ error: "Model returned an empty response." }, { status: 502 });
    }

    return NextResponse.json({ text: generated.trim() });
  } catch {
    return NextResponse.json({ error: "Failed to reach Hugging Face API." }, { status: 502 });
  }
}
