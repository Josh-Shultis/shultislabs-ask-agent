/** Salted, daily-rotating hash of the client IP. Raw IPs are never stored. */
export async function clientId(request: Request): Promise<string> {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`shultislabs-ask:${day}:${ip}`));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function isAllowedOrigin(origin: string | null, extra = ""): boolean {
  if (!origin) return false;
  let u: URL; try { u = new URL(origin); } catch { return false; }
  if (u.protocol !== "https:" && !(u.hostname === "localhost" || u.hostname === "127.0.0.1")) return false;
  const h = u.hostname;
  if (h === "localhost" || h === "127.0.0.1") return true;
  if (h === "shultislabs.com" || h.endsWith(".shultislabs.com")) return true;
  if (h.endsWith(".pages.dev") || h.endsWith(".joshshultis.workers.dev")) return true;
  return extra.split(",").map((s) => s.trim()).filter(Boolean).includes(origin);
}

