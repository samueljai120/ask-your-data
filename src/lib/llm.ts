/**
 * OpenRouter client with FREE -> CHEAP fallback rotation.
 *
 * Why this exists (and why it's a feature, not plumbing): free models on
 * OpenRouter are rate-limited and occasionally unavailable. Instead of failing,
 * we rotate through an ordered list of models until one answers. The route
 * surfaces which model actually responded, so the UI can show
 * "primary rate-limited -> fell back to X" — a concrete resilience story.
 *
 * Config via env (see .env.example):
 *   OPENROUTER_API_KEY   required for live calls
 *   OPENROUTER_MODELS    comma-separated, in priority order (optional)
 */

// Fast-and-cheap chain. A small, fast paid model leads for snappy UX (~1-3s,
// ~$0.0001/query — pennies for hundreds of demo runs); free models follow as
// fallback if it ever errors or rate-limits. Override via OPENROUTER_MODELS to
// go fully free (just list the :free models first).
const DEFAULT_MODELS = [
  "openai/gpt-4o-mini", // fast + cheap — primary, for a snappy demo
  "openai/gpt-oss-120b:free", // free fallbacks if the primary errors
  "google/gemma-4-31b-it:free",
  "meta-llama/llama-3.3-70b-instruct:free",
];

export function getModels(): string[] {
  const fromEnv = process.env.OPENROUTER_MODELS?.split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return fromEnv && fromEnv.length > 0 ? fromEnv : DEFAULT_MODELS;
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type ChatResult = {
  content: string;
  model: string; // the model that actually answered
  attempts: { model: string; ok: boolean; error?: string }[];
  tokens?: number; // total tokens reported by the provider
};

export class LlmError extends Error {
  attempts: { model: string; ok: boolean; error?: string }[];
  constructor(message: string, attempts: ChatResult["attempts"]) {
    super(message);
    this.attempts = attempts;
  }
}

export async function chat(
  messages: ChatMessage[],
  opts: { temperature?: number; json?: boolean } = {},
): Promise<ChatResult> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) {
    throw new LlmError("OPENROUTER_API_KEY is not set.", []);
  }

  const models = getModels();
  const attempts: ChatResult["attempts"] = [];

  for (const model of models) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://leumastudio.com",
          "X-Title": "Ask-Your-Data",
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: opts.temperature ?? 0,
          ...(opts.json ? { response_format: { type: "json_object" } } : {}),
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        attempts.push({ model, ok: false, error: `${res.status}: ${text.slice(0, 200)}` });
        // 429 / 5xx / model errors -> rotate to next model.
        continue;
      }

      const data = await res.json();
      const content: string | undefined = data?.choices?.[0]?.message?.content;
      if (!content) {
        attempts.push({ model, ok: false, error: "Empty completion." });
        continue;
      }

      attempts.push({ model, ok: true });
      return { content, model, attempts, tokens: data?.usage?.total_tokens };
    } catch (err) {
      attempts.push({ model, ok: false, error: (err as Error).message });
      continue;
    }
  }

  throw new LlmError("All models failed or were rate-limited.", attempts);
}
