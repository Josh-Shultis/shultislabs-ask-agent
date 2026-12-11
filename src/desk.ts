import { Agent } from "agents";

import { validateInquiry, type Inquiry, type SubmitResult } from "./validation";
export { validateInquiry, type Inquiry, type SubmitResult };

/** Limits (per hashed client per window). */
export const LIMITS = {
  chat: { max: 20, windowSec: 600 },
  contact: { max: 3, windowSec: 86400 },
  chatGlobalDaily: { max: 2000, windowSec: 86400 },
};

/**
 * Singleton Durable Object (SQLite) that stores contact inquiries and enforces
 * rate limits for the public chat. Client identifiers are salted SHA-256 hashes,
 * never raw IP addresses.
 */
export class InquiryDesk extends Agent<Env> {
  async onStart() {
    this.sql`CREATE TABLE IF NOT EXISTS inquiries (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, client TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, organization TEXT, topic TEXT NOT NULL, message TEXT NOT NULL, via TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new')`;
    this.sql`CREATE TABLE IF NOT EXISTS hits (bucket TEXT NOT NULL, client TEXT NOT NULL, at INTEGER NOT NULL)`;
    this.sql`CREATE INDEX IF NOT EXISTS hits_idx ON hits(bucket, client, at)`;
  }

  private allow(bucket: keyof typeof LIMITS, client: string, now = Date.now()): boolean {
    const { max, windowSec } = LIMITS[bucket];
    const since = now - windowSec * 1000;
    this.sql`DELETE FROM hits WHERE at < ${now - 86400 * 1000}`;
    const [{ n }] = this.sql<{ n: number }>`SELECT count(*) AS n FROM hits WHERE bucket = ${bucket} AND client = ${client} AND at >= ${since}`;
    if (n >= max) return false;
    this.sql`INSERT INTO hits (bucket, client, at) VALUES (${bucket}, ${client}, ${now})`;
    return true;
  }

  async checkChat(client: string): Promise<{ ok: boolean; reason?: string }> {
    if (!this.allow("chatGlobalDaily", "*")) return { ok: false, reason: "The research guide has reached its daily limit. Please use the contact page." };
    if (!this.allow("chat", client)) return { ok: false, reason: "You're sending messages quickly. Please wait a few minutes and try again." };
    return { ok: true };
  }

  async submit(input: Partial<Inquiry>, client: string, via: "chat" | "form"): Promise<SubmitResult> {
    const v = validateInquiry(input);
    if (!v.ok) return v;
    if (!this.allow("contact", client)) return { ok: false, error: "Too many inquiries from this connection today. Please email Josh directly." };
    const id = crypto.randomUUID();
    const q = v.value;
    this.sql`INSERT INTO inquiries (id, created_at, client, name, email, organization, topic, message, via) VALUES (${id}, ${new Date().toISOString()}, ${client}, ${q.name}, ${q.email}, ${q.organization ?? null}, ${q.topic}, ${q.message}, ${via})`;
    return { ok: true, id };
  }

  async list(limit = 50) {
    return this.sql`SELECT id, created_at, name, email, organization, topic, message, via, status FROM inquiries ORDER BY created_at DESC LIMIT ${Math.min(Math.max(1, limit), 200)}`;
  }
}
