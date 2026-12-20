import { z } from "zod";
import type { Bindings } from "./env";

/** Google's Gemma on Cloudflare's free allowance: quick enough for small talk, good at Telugu and Hindi. */
const DEFAULT_CLOUDFLARE_MODEL = "@cf/google/gemma-4-26b-a4b-it";

interface Question {
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
}

const chatReply = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) });

/** Asks for plain text. */
export async function askGemma(env: Bindings, question: Question, format: Record<string, unknown> = {}): Promise<string> {
  const reply: unknown = await env.AI.run(env.CLOUDFLARE_MODEL?.trim() || DEFAULT_CLOUDFLARE_MODEL, {
    messages: [
      { role: "system", content: question.system },
      { role: "user", content: question.user },
    ],
    max_tokens: question.maxTokens,
    temperature: question.temperature,
    chat_template_kwargs: { enable_thinking: false },
    ...format,
  });
  return chatReply.parse(reply).choices[0]?.message.content ?? "";
}

/** Asks for JSON in a given shape, and checks that it really has that shape. */
export async function askGemmaFor<T>(
  env: Bindings,
  question: Question & { schema: z.ZodType<T>; jsonSchema: Record<string, unknown> },
): Promise<T> {
  const text = await askGemma(env, question, {
    response_format: { type: "json_schema", json_schema: question.jsonSchema },
  });
  return question.schema.parse(JSON.parse(text));
}
