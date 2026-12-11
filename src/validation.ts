export interface Inquiry { name: string; email: string; organization?: string; topic: string; message: string }
export type SubmitResult = { ok: true; id: string } | { ok: false; error: string };

const EMAIL = /^[^\s@<>()]{1,64}@[^\s@<>()]{1,190}\.[a-z]{2,24}$/i;
const clean = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max) : "");

export function validateInquiry(input: Partial<Inquiry>): { ok: true; value: Inquiry } | { ok: false; error: string } {
  const value: Inquiry = {
    name: clean(input.name, 120), email: clean(input.email, 254), organization: clean(input.organization, 160) || undefined,
    topic: clean(input.topic, 60) || "general", message: clean(input.message, 4000),
  };
  if (value.name.length < 2) return { ok: false, error: "A name is required." };
  if (!EMAIL.test(value.email)) return { ok: false, error: "A valid email address is required." };
  if (value.message.length < 10) return { ok: false, error: "Please include a short message (10+ characters)." };
  return { ok: true, value };
}

