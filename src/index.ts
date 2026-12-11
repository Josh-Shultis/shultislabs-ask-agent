import { AIChatAgent } from "@cloudflare/ai-chat";
import { routeAgentRequest, getAgentByName } from "agents";
import { convertToModelMessages } from "ai";
import { runChat, sanitizeHttpMessages, toNdjson, workersModel } from "./chat";
import { InquiryDesk } from "./desk";
import { CORPUS_BUILT_AT, publicIndex } from "./retrieval";
import { ASSETS } from "./generated/static";
import { clientId, isAllowedOrigin } from "./http";

export { clientId, isAllowedOrigin };

export { InquiryDesk };

const VERSION = "1.0.0";

const desk = (env: Env) => getAgentByName(env.InquiryDesk, "main");

/** WebSocket chat agent (for @cloudflare/ai-chat `useAgentChat` clients): persisted, resumable, same tools & prompt. */
export class AskAgent extends AIChatAgent<Env> {
  maxPersistedMessages = 40;
  private client = "ws";

  async onConnect(connection: Parameters<AIChatAgent<Env>["onConnect"]>[0], ctx: Parameters<AIChatAgent<Env>["onConnect"]>[1]) {
    this.client = await clientId(ctx.request);
    return super.onConnect(connection, ctx);
  }

  async onChatMessage() {
    const d = await desk(this.env);
    const gate = await d.checkChat(this.client);
    if (!gate.ok) return new Response(gate.reason, { status: 429 });
    const result = runChat(workersModel(this.env), await convertToModelMessages(this.messages), {
      submitInquiry: (q) => d.submit(q, this.client, "chat"),
    });
    return result.toUIMessageStreamResponse();
  }
}

function cors(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin, env.EXTRA_ORIGINS)) return {};
  return { "access-control-allow-origin": origin!, "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400", vary: "Origin" };
}

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};
const PAGE_CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'self' https://shultislabs.com https://*.shultislabs.com https://*.pages.dev; base-uri 'none'; form-action 'self'";

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...SECURITY_HEADERS, ...headers } });
}

async function readBody(request: Request, max = 32_000): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > max) return null;
  try { const v = JSON.parse(text); return v && typeof v === "object" ? v : null; } catch { return null; }
}

function bearerOk(request: Request, secret?: string): boolean {
  if (!secret || secret.length < 24) return false;
  const got = request.headers.get("authorization") || "";
  const want = `Bearer ${secret}`;
  if (got.length !== want.length) return false;
  let diff = 0; for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const ch = cors(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: ch["access-control-allow-origin"] ? 204 : 403, headers: ch });

    // Static UI and brand assets.
    const asset = request.method === "GET" ? ASSETS[url.pathname === "/" ? "/index.html" : url.pathname] : undefined;
    if (asset) {
      const headers: Record<string, string> = { "content-type": asset.type, "cache-control": asset.type.startsWith("text/html") ? "no-cache" : "public, max-age=86400", ...SECURITY_HEADERS };
      if (asset.type.startsWith("text/html")) headers["content-security-policy"] = PAGE_CSP;
      if (url.pathname === "/widget.js") headers["access-control-allow-origin"] = "*";
      return new Response(asset.body(), { headers });
    }

    if (url.pathname === "/healthz") return json({ ok: true, service: "shultislabs-ask-agent", version: VERSION, corpus: { chunks: publicIndex().docs.length, builtAt: CORPUS_BUILT_AT } }, 200, ch);

    if (url.pathname === "/api/search" && request.method === "GET") {
      const q = (url.searchParams.get("q") || "").slice(0, 300);
      return json({ query: q, results: publicIndex().search(q, 5) }, 200, ch);
    }

    if (url.pathname === "/api/chat" && request.method === "POST") {
      if (request.headers.get("origin") && !ch["access-control-allow-origin"] && new URL(request.headers.get("origin")!).host !== url.host) return json({ error: "Origin not allowed" }, 403);
      const body = await readBody(request);
      const messages = sanitizeHttpMessages(body?.messages);
      if (!messages.length || messages[messages.length - 1].role !== "user") return json({ error: "Send {messages:[{role:'user',content:'...'}]}" }, 400, ch);
      const client = await clientId(request);
      const d = await desk(env);
      const gate = await d.checkChat(client);
      if (!gate.ok) return json({ error: gate.reason }, 429, ch);
      const result = runChat(workersModel(env), messages, { submitInquiry: (q) => d.submit(q, client, "chat") }, request.signal);
      if (url.searchParams.get("format") === "json") {
        const [text, steps] = await Promise.all([result.text, result.steps]);
        const sources = steps.flatMap((s) => s.toolResults).filter((r) => r.toolName === "search_public_research")
          .flatMap((r) => ((r.output as { results?: Array<{ title: string; url: string }> })?.results || []).map(({ title, url }) => ({ title, url })));
        return json({ reply: text, sources }, 200, ch);
      }
      return new Response(toNdjson(result), { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", ...SECURITY_HEADERS, ...ch } });
    }

    if (url.pathname === "/api/contact" && request.method === "POST") {
      const body = await readBody(request, 8000);
      if (!body) return json({ error: "Invalid JSON" }, 400, ch);
      if (typeof body.website === "string" && body.website) return json({ ok: true, id: "received" }, 200, ch); // honeypot
      const r = await (await desk(env)).submit(body, await clientId(request), "form");
      return json(r, r.ok ? 201 : 400, ch);
    }

    if (url.pathname === "/api/admin/inquiries" && request.method === "GET") {
      if (!bearerOk(request, env.ADMIN_TOKEN)) return json({ error: env.ADMIN_TOKEN ? "Unauthorized" : "ADMIN_TOKEN secret is not configured" }, env.ADMIN_TOKEN ? 401 : 503);
      return json({ inquiries: await (await desk(env)).list(Number(url.searchParams.get("limit")) || 50) });
    }

    // WebSocket / agent routes: /agents/ask-agent/<session-id>
    if (url.pathname.startsWith("/agents/")) {
      if (url.pathname.startsWith("/agents/inquiry-desk")) return json({ error: "Not found" }, 404);
      const origin = request.headers.get("origin");
      if (origin && !isAllowedOrigin(origin, env.EXTRA_ORIGINS) && new URL(origin).host !== url.host) return json({ error: "Origin not allowed" }, 403);
      return (await routeAgentRequest(request, env, { cors: false })) ?? json({ error: "Not found" }, 404);
    }
    return json({ error: "Not found" }, 404, ch);
  },
} satisfies ExportedHandler<Env>;
