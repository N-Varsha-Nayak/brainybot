import { NextRequest, NextResponse } from "next/server";

type Role = "user" | "assistant";

type ChatMessage = {
  role: Role;
  content: string;
};

type RequestBody = {
  messages?: ChatMessage[];
};

function getTimeoutMs(): number {
  const raw = process.env.HF_REQUEST_TIMEOUT_MS;
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 10_000 && parsed <= 600_000) {
    return parsed;
  }
  return 180_000;
}

function normalizeSpaceUrl(url: string): string {
  return url.endsWith("/") ? url.slice(0, -1) : url;
}

function extractSpaceText(sseBody: string): string {
  const lines = sseBody.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trim() === "event: complete") {
      const dataLine = lines[index + 1] ?? "";
      if (!dataLine.startsWith("data:")) {
        continue;
      }
      const raw = dataLine.slice(5).trim();
      const parsed = JSON.parse(raw) as [string | null, unknown];
      return (parsed[0] ?? "").trim();
    }
  }
  return "";
}

function buildGradioHistory(messages: ChatMessage[]): Array<[string, string]> {
  const history: Array<[string, string]> = [];
  let pendingUser: string | null = null;

  for (const message of messages) {
    if (message.role === "user") {
      pendingUser = message.content;
      continue;
    }

    if (message.role === "assistant" && pendingUser) {
      history.push([pendingUser, message.content]);
      pendingUser = null;
    }
  }

  return history;
}

async function callSpace(
  spaceUrl: string,
  message: string,
  history: Array<[string, string]>,
  signal: AbortSignal,
): Promise<string> {
  const submitResponse = await fetch(`${normalizeSpaceUrl(spaceUrl)}/gradio_api/call/chat_fn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      data: [message, history],
    }),
    cache: "no-store",
    signal,
  });

  if (!submitResponse.ok) {
    const raw = await submitResponse.text();
    throw new Error(`Space submit failed (${submitResponse.status}): ${raw.slice(0, 200)}`);
  }

  const submitPayload = (await submitResponse.json()) as { event_id?: string };
  if (!submitPayload.event_id) {
    throw new Error("Space did not return event_id.");
  }

  const resultResponse = await fetch(
    `${normalizeSpaceUrl(spaceUrl)}/gradio_api/call/chat_fn/${submitPayload.event_id}`,
    {
      method: "GET",
      cache: "no-store",
      signal,
    },
  );

  if (!resultResponse.ok) {
    const raw = await resultResponse.text();
    throw new Error(`Space result failed (${resultResponse.status}): ${raw.slice(0, 200)}`);
  }

  const sseBody = await resultResponse.text();
  const text = extractSpaceText(sseBody);
  if (!text) {
    throw new Error("Space returned empty output.");
  }
  return text;
}

export async function POST(request: NextRequest) {
  const token = process.env.HF_API_KEY;
  const model = process.env.HF_MODEL;
  const spaceUrl = process.env.HF_SPACE_URL;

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

  const latestUserMessage =
    [...messages].reverse().find((message) => message.role === "user")?.content?.trim() ?? "";
  if (!latestUserMessage) {
    return NextResponse.json({ error: "No user message found." }, { status: 400 });
  }
  const historyForSpace = buildGradioHistory(messages);

  try {
    const controller = new AbortController();
    const timeoutMs = getTimeoutMs();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      if (spaceUrl) {
        const text = await callSpace(spaceUrl, latestUserMessage, historyForSpace, controller.signal);
        return NextResponse.json({ text });
      }

      if (!token || !model) {
        return NextResponse.json(
          {
            error:
              "Set HF_SPACE_URL to your Space URL (recommended), or set HF_API_KEY and HF_MODEL for router mode.",
          },
          { status: 500 },
        );
      }

      const response = await fetch("https://router.huggingface.co/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: messages.map((message) => ({
            role: message.role,
            content: message.content,
          })),
          temperature: 0.7,
          max_tokens: 320,
        }),
        cache: "no-store",
        signal: controller.signal,
      });

      const rawBody = await response.text();
      const payload = rawBody
        ? (JSON.parse(rawBody) as
            | {
                error?: { message?: string } | string;
                choices?: { message?: { content?: string } }[];
              }
            | null)
        : null;

      if (!response.ok) {
        let errorMessage = "Hugging Face API error.";
        if (payload?.error) {
          if (typeof payload.error === "string") {
            errorMessage = payload.error;
          } else if (payload.error.message) {
            errorMessage = payload.error.message;
          }
        }
        return NextResponse.json({ error: errorMessage }, { status: response.status });
      }

      const generated = payload?.choices?.[0]?.message?.content ?? "";
      if (!generated.trim()) {
        return NextResponse.json({ error: "Model returned an empty response." }, { status: 502 });
      }

      return NextResponse.json({ text: generated.trim() });
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      const timeoutMs = getTimeoutMs();
      return NextResponse.json(
        {
          error: `Request timed out while waiting for Hugging Face model response (${Math.round(timeoutMs / 1000)}s limit).`,
        },
        { status: 504 },
      );
    }
    return NextResponse.json({ error: "Failed to reach Hugging Face API." }, { status: 502 });
  }
}
