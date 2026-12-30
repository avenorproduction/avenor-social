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

export type AnthropicContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; url: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; toolUseId: string; content: string; isError?: boolean };

/** Definición de herramienta — se traduce 1:1 a `Anthropic.Tool` (docs/AI_AGENTS.md § Concierge). */
export type AnthropicToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type AnthropicToolChoice = "auto" | "none" | { name: string };

export type AnthropicCallInput = {
  model: string;
  system: string;
  messages: { role: "user" | "assistant"; content: string | AnthropicContentBlock[] }[];
  maxTokens: number;
  /** Sin `tools`, el comportamiento es idéntico al de siempre — ningún llamador existente pasa esto. */
  tools?: AnthropicToolDefinition[];
  toolChoice?: AnthropicToolChoice;
};

function toAnthropicContent(content: string | AnthropicContentBlock[]): Anthropic.MessageParam["content"] {
  if (typeof content === "string") return content;
  return content.map((block): Anthropic.ContentBlockParam => {
    switch (block.type) {
      case "text":
        return { type: "text", text: block.text };
      case "image":
        return { type: "image", source: { type: "url", url: block.url } };
      case "tool_use":
        return { type: "tool_use", id: block.id, name: block.name, input: block.input as Record<string, unknown> };
      case "tool_result":
        return { type: "tool_result", tool_use_id: block.toolUseId, content: block.content, is_error: block.isError };
    }
  });
}

function toAnthropicToolChoice(choice: AnthropicToolChoice): Anthropic.ToolChoice {
  if (choice === "auto") return { type: "auto" };
  if (choice === "none") return { type: "none" };
  return { type: "tool", name: choice.name };
}

export type AnthropicCallResult = {
  text: string;
  /** Vacío si no se pasaron `tools` — los llamadores existentes pueden ignorar este campo. */
  toolUses: { id: string; name: string; input: unknown }[];
  stopReason: Anthropic.StopReason | null;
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
    ...(input.tools ? { tools: input.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema as Anthropic.Tool["input_schema"] })) } : {}),
    ...(input.toolChoice ? { tool_choice: toAnthropicToolChoice(input.toolChoice) } : {}),
  });

  const text = response.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n");

  const toolUses = response.content
    .filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use")
    .map((block) => ({ id: block.id, name: block.name, input: block.input }));

  const inPrice = getPrice("anthropic", input.model, "token_in");
  const outPrice = getPrice("anthropic", input.model, "token_out");
  if (!inPrice || !outPrice) {
    throw new Error(`Falta precio registrado para anthropic/${input.model} en pricing.ts`);
  }

  const costUsd =
    response.usage.input_tokens * inPrice.priceUsd + response.usage.output_tokens * outPrice.priceUsd;

  return {
    text,
    toolUses,
    stopReason: response.stop_reason,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
    costUsd,
  };
}
