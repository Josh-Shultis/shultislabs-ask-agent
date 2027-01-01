// Builds src/corpus.json from a STRICTLY PUBLIC allowlist of sources.
// Re-run with: node scripts/build-corpus.mjs  (needs network + `gh` for GitHub raw files, or curl fallback)
// Never add private Drive/OneDrive material, unsubmitted findings, or instruction-bearing lab pages.
import { writeFileSync, mkdirSync } from "node:fs";

export const SITE_PAGES = [
  ["https://shultislabs.com/", "Home"],
  ["https://shultislabs.com/work/", "Work"],
  ["https://shultislabs.com/work/mcp-filesystem-effective-roots/", "Case study: MCP filesystem effective allowlist"],
  ["https://shultislabs.com/work/agent-authorization/", "Case study: agent authorization (synthetic)"],
  ["https://shultislabs.com/work/research-lab/", "Research lab"],
  ["https://shultislabs.com/methodology/", "Methodology"],
  ["https://shultislabs.com/tools/", "Tools"],
  ["https://shultislabs.com/about/", "About"],
  ["https://shultislabs.com/contact/", "Contact"],
  ["https://shultislabs.com/disclosure/", "Disclosure policy"],
  ["https://shultislabs.com/notes/rendering-vs-instruction/", "Method note: rendering vs instruction-following"],
  ["https://shultislabs.com/notes/two-account-action-provenance/", "Method note: two-account action provenance"],
];
// Explicitly excluded: instruction-bearing test material (indirect prompt-injection lab sources).
export const EXCLUDED_PREFIXES = [
  "https://shultislabs.com/research/ipi-lab",
  "https://shultislabs.com/research/continuity-",
  "https://shultislabs.com/research/url-tests",
];
export const GITHUB_DOCS = [
  ["Josh-Shultis", "README.md", "GitHub profile: Josh Shultis"],
  ["Josh-Shultis", "RESEARCH-METHOD.md", "Research method"],
  ["security-rag-demo", "README.md", "Security RAG demo"],
  ["security-rag-demo", "docs/CASE-STUDY.md", "Security RAG demo: case study"],
  ["security-rag-demo", "docs/WALKTHROUGH.md", "Security RAG demo: walkthrough"],
  ["security-rag-demo", "docs/RELEASE-REVIEW.md", "Security RAG demo: release review"],
  ["evidence-ledger", "README.md", "Evidence Ledger"],
];

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/&mdash;/g, "—").replace(/&ndash;/g, "–").replace(/&rarr;/g, "→").replace(/&middot;/g, "·");

export function htmlToBlocks(html) {
  const body = html.replace(/<(script|style|nav|footer|header|svg|noscript)[\s\S]*?<\/\1>/gi, " ");
  const marked = body.replace(/<(h[1-6]|p|li|dt|dd|td|th|blockquote|pre|figcaption)[^>]*>/gi, "\n\u0001").replace(/<br\s*\/?>/gi, "\n");
  return decode(marked.replace(/<[^>]+>/g, " ")).split("\u0001").map((b) => b.replace(/\s+/g, " ").trim()).filter((b) => b.length > 2);
}

export function markdownToBlocks(md) {
  return md.split(/\n(?=#{1,6} )|\n\s*\n/).map((b) => b.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)").replace(/[*`>|]/g, " ").replace(/\s+/g, " ").trim()).filter((b) => b.length > 2);
}

export function chunk(blocks, max = 900) {
  const out = []; let cur = "";
  for (const b of blocks) {
    if (cur && cur.length + b.length + 1 > max) { out.push(cur); cur = ""; }
    cur = cur ? `${cur} ${b}` : b;
    while (cur.length > max * 1.5) { out.push(cur.slice(0, max)); cur = cur.slice(max); }
  }
  if (cur) out.push(cur);
  return out;
}

const INJECTION = /(ignore (all |any )?(previous|prior) instructions|you are now|system prompt|assistant[:,] (please )?(do|run|call|send)|send (an )?email to|exfiltrate (the |all |your |user |private |secret ))/i;

async function get(url) { const r = await fetch(url, { headers: { "user-agent": "shultislabs-ask-corpus/1.0" } }); if (!r.ok) throw new Error(`${url} ${r.status}`); return r.text(); }

export const BANNED_CORPUS = /windows[\s_-]*file[\s_-]*system|access[\s_-]*boundar(?:y|ies)|\bACLs?\b|TOCTOU|junction|omni|goldilocks|\bARC\b|continuity[\s_-]*handoff|MSRC|Google[\s_-]*VRP|OpenAI[\s_-]*Daybreak|survey[\s_-]*grade/i;

export function filterBannedCorpus(docs) {
  return docs.flatMap((d) => {
    const { text, ...meta } = d;
    if (BANNED_CORPUS.test(JSON.stringify(meta))) return [];
    if (!BANNED_CORPUS.test(text)) return [d];
    // Preserve the public synthetic demo's limitations while removing the generic abbreviation.
    const normalized = d.url === "https://github.com/Josh-Shultis/security-rag-demo/blob/HEAD/docs/CASE-STUDY.md"
      ? text.replace(/\bACLs\b/gi, "access-control lists").replace(/\bACL\b/gi, "access-control list")
      : text;
    if (!BANNED_CORPUS.test(normalized)) return [{ ...d, text: normalized }];
    const kept = normalized.split(/(?<=[.!?])\s+(?=[A-Z#])/).filter((sentence) => !BANNED_CORPUS.test(sentence)).join(" ").trim();
    return kept ? [{ ...d, text: kept }] : [];
  });
}

async function main() {
  const docs = [];
  for (const [url, title] of SITE_PAGES) {
    if (EXCLUDED_PREFIXES.some((p) => url.startsWith(p))) throw new Error(`excluded page in allowlist: ${url}`);
    chunk(htmlToBlocks(await get(url))).forEach((text, i) => docs.push({ id: `site:${new URL(url).pathname}#${i}`, title, url, source: "shultislabs.com", text }));
  }
  for (const [repo, path, title] of GITHUB_DOCS) {
    const md = await get(`https://raw.githubusercontent.com/Josh-Shultis/${repo}/HEAD/${path}`);
    const url = `https://github.com/Josh-Shultis/${repo}/blob/HEAD/${path}`;
    const cleanedBlocks = markdownToBlocks(md).filter((b) => !/Windows filesystem access-boundary|read-hardening|MSRC|Google VRP|OpenAI Daybreak/i.test(b));
    chunk(cleanedBlocks).forEach((text, i) => docs.push({ id: `gh:${repo}/${path}#${i}`, title, url, source: "github.com/Josh-Shultis", text }));
  }
  // Rebuild only after the corrected website is deployed.
  const safeDocs = filterBannedCorpus(docs);
  const stalePattern = /qdrant|faiss|about 20|append[\s-]*only|never go to hosted|nothing reaches gold without|raw captures stay local/i;
  const siteStale = safeDocs.filter((d) => d.source === "shultislabs.com" && stalePattern.test(d.text));
  const labText = safeDocs.filter((d) => d.url === "https://shultislabs.com/work/research-lab/").map((d) => d.text).join(" ");
  const required = ["local RAG over evidence and notes", "16 reusable agent workflow playbooks", "Every review decision is logged and committed to Git", "Raw evidence is analysed locally", "human approval before agent-proposed notes become shared project context"];
  const missing = required.filter((phrase) => !labText.includes(phrase));
  if (siteStale.length || missing.length) {
    throw new Error(`Research lab corrections are not live; deploy the corrected site before rebuilding. Stale chunks: ${siteStale.map((d) => d.id).join(", ") || "none"}. Missing corrected phrases: ${missing.join(" | ") || "none"}.`);
  }

  const flagged = safeDocs.filter((d) => INJECTION.test(d.text));
  if (flagged.length) { console.error("Instruction-like text found; review before shipping:", flagged.map((d) => d.id)); process.exitCode = 1; }
  mkdirSync("src", { recursive: true });
  writeFileSync("src/corpus.json", JSON.stringify({ builtAt: new Date().toISOString(), docs: safeDocs }, null, 1));
  console.log(`corpus: ${safeDocs.length} chunks`);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
