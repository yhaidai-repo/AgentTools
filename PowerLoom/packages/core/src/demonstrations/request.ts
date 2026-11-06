import { z } from "zod";
import { sensitiveTypesInput } from "../sensitiveTypes";

export const DEMONSTRATION_LABEL = "Demonstration";
const url = z.string().url().refine(value => {
  const u = new URL(value);
  return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password && !u.hash && !u.search;
}, "Use an http(s) URL without credentials, query parameters or fragments");
const startCookie = z.object({
  name: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/, "A cookie name of letters, digits, _ . -"),
  value: z.string().regex(/^[A-Za-z0-9_.@:-]{0,128}$/, "A cookie value of letters, digits, _ . @ : -"),
});

/** "name=value, name=value" as the task form writes start cookies. */
export function parseStartCookies(text: string): { name: string; value: string }[] {
  return text.split(",").map((pair) => pair.trim()).filter(Boolean).map((pair) => ({ name: pair.split("=")[0].trim(), value: pair.split("=").slice(1).join("=").trim() }));
}
// The fields alone, for inputs that extend them (a new task's demonstration); guideRequestSchema adds the cross-field rules.
export const guideRequestFields = z.object({
  mode: z.enum(["local-stack", "remote-url"]), url, allowedOrigins: z.array(url).min(1).max(12),
  branch: z.string().default(""), services: z.array(z.string().min(1)).default([]),
  audience: z.string().min(1), environment: z.string().min(1), permittedActions: z.string().min(1),
  data: z.string().min(1), owner: z.string().min(1), release: z.string().default(""),
  // The build as the requester states it (commit, version), for a remote app that shows none: a guide may rest on it,
  // marked as stated, not observed (user decision 2026-10-30).
  build: z.string().trim().default(""),
  // CSS selectors masked solid in every screenshot before the agent sees it; password inputs always are.
  maskSelectors: z.array(z.string().min(1).max(200)).max(20).default([]),
  sensitiveTypes: sensitiveTypesInput.default([]),
  // Cookies the GIF renderer sets on the entry origin before the first frame, to select seeded demonstration data
  // (e.g. powerloom_vault=demo); plain names and values only, never a session or a secret.
  startCookies: z.array(startCookie).max(5).default([]),
  destination: z.discriminatedUnion("action", [
    z.object({ action: z.literal("unspecified") }),
    z.object({ action: z.literal("create"), site: url, space: z.string().min(1), title: z.string().min(1), parentId: z.string().regex(/^\d+$/) }),
    z.object({ action: z.literal("update"), site: url, space: z.string().min(1), title: z.string().min(1), pageId: z.string().regex(/^\d+$/), version: z.number().int().positive(), sections: z.string().min(1) }),
  ]).default({ action: "unspecified" }),
});
export const guideRequestSchema = guideRequestFields.superRefine((r, ctx) => {
  if (r.mode === "local-stack" && (!r.branch.trim() || !r.services.length)) ctx.addIssue({ code: "custom", message: "Local mode needs the branch and service names" });
  if (!r.allowedOrigins.some(v => new URL(v).origin === new URL(r.url).origin)) ctx.addIssue({ code: "custom", message: "Include the entry URL's origin" });
  if (r.allowedOrigins.some(v => new URL(v).pathname !== "/")) ctx.addIssue({ code: "custom", message: "allowedOrigins must not contain paths" });
});
export type GuideRequest = z.infer<typeof guideRequestSchema>;
export function readGuideRequest(body: string): GuideRequest {
  const match = /\x60{3}demonstration\s*\n([\s\S]*?)\n\x60{3}/.exec(body);
  if (!match) throw new Error("Add a demonstration input block (Tasks → New → demonstration).");
  return guideRequestSchema.parse(JSON.parse(match[1]));
}
// Why a task's body can't run as a demonstration, in words for the task's page and the agent; null when it can.
export function guideRequestProblem(body: string): string | null {
  try {
    readGuideRequest(body);

    return null;
  } catch (error) {
    return requestProblemText(error);
  }
}
function requestProblemText(error: unknown): string {
  if (error instanceof z.ZodError) {
    return "Invalid demonstration input: " + z.prettifyError(error);
  }

  return error instanceof Error ? error.message : String(error);
}
export function guideRequestBlock(request: GuideRequest): string {
  return "\n\n\x60\x60\x60demonstration\n" + JSON.stringify(request, null, 2) + "\n\x60\x60\x60";
}
export function guideUrlAllowed(value: string, origins: string[]): boolean {
  try { const u = new URL(value); return ["https:", "http:"].includes(u.protocol) && !u.username && !u.password && origins.some(o => new URL(o).origin === u.origin); } catch { return false; }
}
