import { createPowerLoomClient, problemDetail } from "@powerloom/client";
import type { ActionLink, ActionResult } from "@powerloom/ui";

// PowerLoom, the .NET backend (the vault's powerloom-backend-delivery note): the web's client, from @powerloom/client.
export const powerloom = createPowerLoomClient(process.env.POWERLOOM_URL);

// An expected failure comes back as ProblemDetails: its detail is the page's message, its optional link (an "Enable it" page) goes with it.
export function powerloomResult(response: { error?: unknown; response: Response }, done: string): ActionResult {
  if (response.response.ok) {
    return { ok: true, message: done };
  }

  const link = problemLink(response.error);

  return { ok: false, message: problemDetail(response.error, response.response), ...(link && { pageLink: link }) };
}

// Only an https link is shown: the backend vets it, and the page doesn't trust it blindly.
export function problemLink(error: unknown): ActionLink | undefined {
  const link = (error as { link?: { url?: unknown; label?: unknown } } | null | undefined)?.link;

  if (typeof link?.url !== "string" || typeof link.label !== "string" || !link.url.startsWith("https://")) {
    return undefined;
  }

  return { href: link.url, label: link.label };
}
