import Anthropic from "@anthropic-ai/sdk";
import { getPrice } from "../pricing";

let client: Anthropic | null = null;
function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      "ANTHROPIC_API_KEY no está configurada — el AI Gateway necesita esta variable de entorno para llamar a Anthropic de verdad.",
    );
  }
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return client;
}

export type AnthropicContentBlock = { type: "text"; text: string } | { type: "image"; url: string };

export type AnthropicCallInput = {
  model: string;
  system: string;
  messages: { role: "user" | "assistant"; content: string | AnthropicContentBlock[] }[];
  maxTokens: number;
};

function toAnthropicContent(content: string | AnthropicContentBlock[]): Anthropic.MessageParam["content"] {
  if (typeof content === "string") return content;
  return content.map((block) =>
    block.type === "text" ? { type: "text" as const, text: block.text } : { type: "image" as const, source: { type: "url" as const, url: block.url } },
  );
}

export type AnthropicCallResult = {
  text: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

/** Llamada real a Anthropic — nunca simula una respuesta (docs/PRODUCT_SPEC.md § 21). */
export async function callAnthropic(input: AnthropicCallInput): Promise<AnthropicCallResult> {
  const anthropic = getClient();
  const response = await anthropic.messages.create({
    model: input.model,
    system: input.system,
    max_tokens: input.maxTokens,
    messages: input.messages.map((m) => ({ role: m.role, content: toAnthropicContent(m.content) })),
  });

  const text = response.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n");

  const inPrice = getPrice("anthropic", input.model, "token_in");
  const outPrice = getPrice("anthropic", input.model, "token_out");
  if (!inPrice || !outPrice) {
    throw new Error(`Falta precio registrado para anthropic/${input.model} en pricing.ts`);
  }

  const costUsd =
    response.usage.input_tokens * inPrice.priceUsd + response.usage.output_tokens * outPrice.priceUsd;

  return {
    text,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
    costUsd,
  };
}
