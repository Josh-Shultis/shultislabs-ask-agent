import corpusData from "./corpus.json";

export interface CorpusDoc { id: string; title: string; url: string; source: string; text: string }
export interface SearchHit { title: string; url: string; source: string; snippet: string; score: number }

const STOP = new Set("a an and are as at be by for from has have how i in is it its of on or that the this to was what when where which who why with you your does do did can about me my".split(" "));

export function tokenize(s: string): string[] {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9#.\- ]+/g, " ").split(/\s+/)
    .map((t) => t.replace(/^[.\-]+|[.\-]+$/g, "")).filter((t) => t.length > 1 && !STOP.has(t));
}

interface Indexed { doc: CorpusDoc; tf: Map<string, number>; len: number }

export class PublicIndex {
  private items: Indexed[];
  private df = new Map<string, number>();
  private avgLen: number;
  constructor(public readonly docs: CorpusDoc[]) {
    this.items = docs.map((doc) => {
      const toks = tokenize(`${doc.title} ${doc.title} ${doc.text}`);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) || 0) + 1);
      return { doc, tf, len: toks.length };
    });
    this.avgLen = this.items.reduce((a, i) => a + i.len, 0) / Math.max(1, this.items.length);
  }

  /** BM25 keyword search over the public corpus. Deterministic and auditable. */
  search(query: string, limit = 4): SearchHit[] {
    const q = [...new Set(tokenize(query))].slice(0, 24);
    if (!q.length) return [];
    const N = this.items.length, k1 = 1.4, b = 0.75;
    const scored = this.items.map((it) => {
      let s = 0;
      for (const t of q) {
        const f = it.tf.get(t); if (!f) continue;
        const df = this.df.get(t) || 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * it.len) / this.avgLen)));
      }
      return { it, s };
    }).filter((x) => x.s > 0).sort((a, b2) => b2.s - a.s);
    const seen = new Set<string>(); const out: SearchHit[] = [];
    for (const { it, s } of scored) {
      if (out.length >= limit) break;
      const key = it.doc.id; if (seen.has(key)) continue; seen.add(key);
      out.push({ title: it.doc.title, url: it.doc.url, source: it.doc.source, snippet: it.doc.text.slice(0, 900), score: Math.round(s * 100) / 100 });
    }
    return out;
  }
}

let cached: PublicIndex | undefined;
export function publicIndex(): PublicIndex {
  return (cached ??= new PublicIndex((corpusData as { docs: CorpusDoc[] }).docs));
}
export const CORPUS_BUILT_AT: string = (corpusData as { builtAt: string }).builtAt;
