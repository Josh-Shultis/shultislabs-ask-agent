interface Env {
  AI: Ai;
  AskAgent: DurableObjectNamespace<import("./src/index").AskAgent>;
  InquiryDesk: DurableObjectNamespace<import("./src/desk").InquiryDesk>;
  MODEL?: string;
  AI_GATEWAY_ID?: string;
  EXTRA_ORIGINS?: string;
  ADMIN_TOKEN?: string;
}
declare namespace Cloudflare { interface Env extends globalThis.Env {} }
