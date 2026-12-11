import { streamText, isStepCount, type LanguageModel, type ModelMessage } from "ai";
import { createWorkersAI } from "workers-ai-provider";
import { SYSTEM_PROMPT } from "./prompt";
import { createTools, type ToolContext } from "./tools";

export const DEFAULT_MODEL = "@cf/zai-org/glm-4.7-flash";

export function workersModel(env: Env): LanguageModel {
  const workersai = createWorkersAI({ binding: env.AI, ...(env.AI_GATEWAY_ID ? { gateway: { id: env.AI_GATEWAY_ID } } : {}) });
  return workersai((env.MODEL || DEFAULT_MODEL) as Parameters<typeof workersai>[0]);
}

export function runChat(model: LanguageModel, messages: ModelMessage[], ctx: ToolContext, abortSignal?: AbortSignal) {
  return streamText({
    model, system: SYSTEM_PROMPT, messages: messages.slice(-12), tools: createTools(ctx),
    stopWhen: isStepCount(4), maxOutputTokens: 900, temperature: 0.2, abortSignal,
  });
}

/** Simple HTTP chat input: [{role:"user"|"assistant", content:string}] — system/tool roles are dropped. */
export function sanitizeHttpMessages(input: unknown): ModelMessage[] {
  if (!Array.isArray(input)) return [];
  return input.slice(-12).flatMap((m): ModelMessage[] => {
    if (!m || typeof m !== "object") return [];
    const { role, content } = m as { role?: unknown; content?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim()) return [];
    return [{ role, content: content.slice(0, role === "user" ? 2000 : 4000) }];
  });
}

/** Converts the model stream into compact NDJSON events for the vanilla web UI. */
export function toNdjson(result: ReturnType<typeof runChat>): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        for await (const part of result.fullStream as AsyncIterable<Record<string, unknown>>) {
          if (part.type === "text-delta") send({ t: "text", d: (part.text ?? part.delta ?? "") as string });
          else if (part.type === "tool-call") send({ t: "tool", name: part.toolName });
          else if (part.type === "tool-result") {
            const out = (part.output ?? part.result) as { results?: Array<{ title: string; url: string }>; ok?: boolean; reference?: string } | undefined;
            if (part.toolName === "search_public_research" && out?.results) send({ t: "sources", items: out.results.map((r) => ({ title: r.title, url: r.url })) });
            if (part.toolName === "submit_contact_inquiry") send({ t: "contact", ok: !!out?.ok, reference: out?.reference });
          } else if (part.type === "error") send({ t: "error", d: "The model had a problem answering. Please try again." });
        }
        send({ t: "done" });
      } catch (e) {
        console.error("chat stream error", e);
        send({ t: "error", d: "The research guide is temporarily unavailable. Please try again shortly." });
      } finally { controller.close(); }
    },
  });
}
