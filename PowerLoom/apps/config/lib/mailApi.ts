import type { PowerLoomClient } from "@powerloom/client";
import type { ActionResult } from "@powerloom/ui";
import { field } from "@/lib/formFields";
import { powerloom, powerloomResult } from "@/lib/powerloom";

// What Integrations → Mail sends to PowerLoom's mail API (plan AD). The client is a parameter so a test can answer for PowerLoom.

export function mailOAuthBody(form: FormData) {
  return {
    googleClientId: field(form, "googleClientId"),
    googleClientSecret: field(form, "googleClientSecret") || null,
    microsoftClientId: field(form, "microsoftClientId"),
    microsoftClientSecret: field(form, "microsoftClientSecret") || null,
    microsoftTenant: field(form, "microsoftTenant") || null,
  };
}

// An empty IMAP password stays null: PowerLoom keeps the saved one (and asks for it again when the host, port or user changed).
export function mailboxBody(form: FormData) {
  return {
    id: field(form, "id") || null,
    name: field(form, "name"),
    kind: field(form, "kind"),
    enabled: field(form, "enabled") !== "false",
    folder: field(form, "folder"),
    imapHost: field(form, "imapHost"),
    imapPort: Number(field(form, "imapPort")) || 993,
    imapSsl: form.get("imapSsl") === "on",
    imapUser: field(form, "imapUser"),
    imapPassword: field(form, "imapPassword") || null,
    dmarcAuthservId: field(form, "dmarcAuthservId"),
    linkJobSubjects: linesOf(field(form, "linkJobSubjects")),
  };
}

export async function saveMailOAuth(vault: string, form: FormData, client: PowerLoomClient = powerloom): Promise<ActionResult> {
  const saved = await client.PUT("/api/vaults/{vault}/mail/oauth", { params: { path: { vault } }, body: mailOAuthBody(form) });

  return powerloomResult(saved, "Saved. Gmail and Microsoft 365 mailboxes sign in with these apps.");
}

export async function saveMailbox(vault: string, form: FormData, client: PowerLoomClient = powerloom): Promise<ActionResult> {
  const saved = await client.PUT("/api/vaults/{vault}/mail/mailboxes", { params: { path: { vault } }, body: mailboxBody(form) });

  return powerloomResult(saved, saved.data && !saved.data.isConnected ? "Saved. Sign in to connect it." : "Saved.");
}

// Asks the mailbox's server with the saved sign-in or password: it signs in and opens its folder, or why not.
export async function testMailbox(vault: string, id: string, client: PowerLoomClient = powerloom): Promise<ActionResult> {
  const checked = await client.POST("/api/vaults/{vault}/mail/mailboxes/{id}/test", { params: { path: { vault, id } } });

  return checked.data ? { ok: checked.data.ok, message: checked.data.message } : powerloomResult(checked, "");
}

export async function disconnectMailbox(vault: string, id: string, client: PowerLoomClient = powerloom): Promise<ActionResult> {
  const removed = await client.DELETE("/api/vaults/{vault}/mail/mailboxes/{id}", { params: { path: { vault, id } } });

  return powerloomResult(removed, "Disconnected. Its sync position and the mails it recorded are gone.");
}

function linesOf(text: string): string[] {
  return text.split("\n").map((line) => line.trim()).filter((line) => line !== "");
}
