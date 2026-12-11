import { MockLanguageModelV4 } from "ai/test";
import { simulateReadableStream } from "ai";

const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } };
const finish = (unified: string) => ({ type: "finish", finishReason: { unified, raw: unified }, usage });

/** Mock model: step 1 calls a tool, step 2 answers with text. */
export function scriptedModel(toolName: string, input: unknown, answer: string) {
  let call = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      call++;
      const chunks = call === 1
        ? [{ type: "stream-start", warnings: [] }, { type: "tool-call", toolCallId: "c1", toolName, input: JSON.stringify(input) }, finish("tool-calls")]
        : [{ type: "stream-start", warnings: [] }, { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: answer }, { type: "text-end", id: "t" }, finish("stop")];
      return { stream: simulateReadableStream({ chunks: chunks as never[] }) } as never;
    },
  });
}
export async function readNdjson(stream: ReadableStream<Uint8Array>) {
  const text = await new Response(stream).text();
  return text.trim().split("\n").map((l) => JSON.parse(l));
}
