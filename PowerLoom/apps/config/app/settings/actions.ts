"use server";

import { addLocalRepoAction, enableRepoAction, removeRepoAction, parseChecksText, readOperationsView, runCleanupAction, saveOperationsSettingsAction, saveRepoCommandsAction, saveBrowserSettingsAction, saveSandboxSettingsAction, saveWorkHoursSettingsAction, syncPullRequestsAction } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { runConfigAction } from "@/lib/actionContext";
import { getDb } from "@/lib/db";
import { changedLogRetention } from "@/lib/logRetention";
import { savedCommandsMessage } from "./savedCommandsMessage";
import { requireVault } from "@/lib/currentVault";
import { missingAdoFields } from "@/lib/adoConnectionFields";
import { field, isEnabled } from "@/lib/formFields";
import { saveLinkJob, saveTrusted } from "@/lib/mailApi";
import { combinedSaveResult, type SavePart } from "@/lib/saveParts";
import { powerloom, powerloomResult } from "@/lib/powerloom";
import { messageResult } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { CleanupPreviewState } from "@/models/CleanupPreviewState";
import type { AzureLoginStart } from "@/models/AzureLoginStart";
import type { AzureLoginStatus } from "@/models/AzureLoginStatus";
import type { CodexLoginStart, CodexLoginStatus } from "@/lib/aiProviders";

// The integration's switch and fields; an empty token keeps the saved one (user decision 2026-10-06). PowerLoom saves
// them and schedules the vault's jobs from the saved settings: nothing to apply here.
export async function saveAdoIntegration(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const vault = await requireVault();
  const enabled = isEnabled(form);
  const missing = enabled ? missingAdoFields(form) : [];

  if (missing.length > 0) {
    return { ok: false, message: `To switch Azure DevOps on, fill in: ${missing.join(", ")}.` };
  }

  const saved = await powerloom.PUT("/api/vaults/{vault}/ado/connection", {
    params: { path: { vault } },
    body: { enabled, orgUrl: field(form, "orgUrl"), project: field(form, "project"), team: field(form, "team"), user: field(form, "user"), pat: field(form, "pat") },
  });
  const result = powerloomResult(saved, enabled ? "Saved. The integration is on: PBI sync, mail sync and pull request sync run as configured below." : "Saved. The integration is off: nothing is read from Azure DevOps for this vault.");

  revalidatePath("/", "layout");

  return result;
}

export async function saveSettings(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const vault = await requireVault();
  const enabled = isEnabled(form);
  const saved = await powerloom.PUT("/api/vaults/{vault}/ado/pbi-sync-settings", {
    params: { path: { vault } },
    body: { enabled, cron: field(form, "cron"), maxItemsPerRun: Number(field(form, "maxItemsPerRun")), sprint: field(form, "sprint") || "current" },
  });
  const result = powerloomResult(saved, enabled ? "Saved. The next sync uses these settings." : "Saved. ADO PBI sync is off for this vault.");

  revalidatePath("/", "layout");

  return result;
}

export async function saveImportSettingsAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const vault = await requireVault();
  const enabled = isEnabled(form);
  const saved = await powerloom.PUT("/api/vaults/{vault}/import-sources", {
    params: { path: { vault } },
    body: { enabled, cron: field(form, "cron"), maxItemsPerRun: Number(field(form, "maxItemsPerRun")) },
  });
  const synced = powerloomResult(saved, enabled ? "Saved. The next import uses these settings." : "Saved. Mail sync is off for this vault.");
  const result = combinedSaveResult(await mailSyncParts(vault, form, synced), synced);

  revalidatePath("/", "layout");

  return result;
}

// The Mail sync card saves its schedule, the whole PowerLoom's trusted addresses and, with Azure DevOps, the PBI link job with its
// one Save; each failed part is named. A part's fields are missing while PowerLoom isn't reachable (or, for the link job, without
// Azure DevOps), so an empty form never overwrites what is saved.
async function mailSyncParts(vault: string, form: FormData, synced: ActionResult): Promise<SavePart[]> {
  return [
    { label: "Schedule", result: synced },
    { label: "Trusted addresses", result: form.has("addresses") ? await saveTrusted(form) : null },
    { label: "PBIs linked in mails", result: form.has("mailboxId") ? await saveLinkJob(vault, form) : null },
  ];
}

export async function saveCleanupSettingsAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const vault = await requireVault();
  const dryRun = form.get("dryRun") === "on";
  const saved = await powerloom.PUT("/api/vaults/{vault}/cleanup", {
    params: { path: { vault } },
    body: {
      dryRun,
      closedPbiDays: Number(field(form, "closedPbiDays")),
      trashDays: Number(field(form, "trashDays")),
      runEventDays: Number(field(form, "runEventDays")),
      failedRunEventDays: Number(field(form, "failedRunEventDays")),
      browserArtefactDays: Number(field(form, "browserArtefactDays")),
      failedRunBrowserArtefactDays: Number(field(form, "failedRunBrowserArtefactDays")),
      sqlSnapshotDays: Number(field(form, "sqlSnapshotDays")),
      sqlAutoBackupDays: Number(field(form, "sqlAutoBackupDays")),
      storageLimitMb: Number(field(form, "storageLimitMb")),
    },
  });
  const result = powerloomResult(saved, dryRun ? "Saved. The next cleanup only reports what would go." : "Saved. The next cleanup deletes what is past its keep period.");
  const logProblem = result.ok ? await saveLogRetention(form) : null;

  revalidatePath("/", "layout");

  return logProblem ?? result;
}

// The rows' "all vaults" log periods, for the whole PowerLoom; null when nothing changed or all saved.
async function saveLogRetention(form: FormData): Promise<ActionResult | null> {
  const changed = changedLogRetention(form, await readOperationsView(getDb()));

  if (Object.keys(changed).length === 0) {
    return null;
  }

  const saved = await runConfigAction(saveOperationsSettingsAction, changed);

  return saved.ok ? null : { ok: false, message: `The vault's cleanup is saved, the log keep periods are not: ${saved.error}` };
}

// Starts the vault's cleanup now (with the saved settings); the report lands on the dashboard's Application tab.
export async function runCleanupServerAction(_previous: ActionResult | null, _form: FormData): Promise<ActionResult> {
  const started = await runConfigAction(runCleanupAction, { vault: await requireVault() });

  return messageResult(started);
}

// Lists what a cleanup would take now, whatever the Dry run switch says; nothing is deleted.
export async function previewCleanupAction(_previous: CleanupPreviewState | null, _form: FormData): Promise<CleanupPreviewState> {
  const previewed = await runConfigAction(runCleanupAction, { vault: await requireVault(), preview: true });

  if (!previewed.ok) {
    return { ok: false, message: previewed.error, report: null };
  }

  return { ok: true, message: previewed.value.message, report: previewed.value.report ?? null };
}

export async function savePullRequestSettingsAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const vault = await requireVault();
  const enabled = isEnabled(form);
  const repos = form.getAll("repos").map(String).filter(Boolean);
  const saved = await powerloom.PUT("/api/vaults/{vault}/ado/pull-request-settings", {
    params: { path: { vault } },
    body: { enabled, cron: field(form, "cron"), maxPullRequestsPerRun: Number(field(form, "maxPullRequestsPerRun")), repos },
  });
  const result = powerloomResult(saved, enabled ? `Saved: ${repos.length === 0 ? "every repo" : `${repos.length} repo(s)`}. The next pull request check uses these settings.` : "Saved. Pull request sync is off for this vault.");

  revalidatePath("/", "layout");

  return result;
}

// Tests what the form holds (the saved token when the field is empty), without saving.
export async function testConnection(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const checked = await powerloom.POST("/api/vaults/{vault}/ado/connection/test", {
    params: { path: { vault: await requireVault() } },
    body: { orgUrl: field(form, "orgUrl"), project: field(form, "project"), team: field(form, "team"), pat: field(form, "pat") },
  });

  if (!checked.response.ok || !checked.data) {
    return powerloomResult(checked, "");
  }

  return { ok: checked.data.ok, message: checked.data.message };
}

// Repository configuration (user decision 2026-10-06), kept by PowerLoom.
export async function setRepoEnabledAction(id: string, enabled: boolean): Promise<void> {
  await runConfigAction(enableRepoAction, { vault: await requireVault(), id, enabled });
  revalidatePath("/", "layout");
}

export async function addLocalRepoServerAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const added = await runConfigAction(addLocalRepoAction, { vault: await requireVault(), name: field(form, "name") });

  revalidatePath("/", "layout");

  return added.ok ? { ok: true, message: `${added.value.name} added and enabled.` } : { ok: false, message: added.error };
}

export async function removeLocalRepoAction(id: string): Promise<void> {
  await runConfigAction(removeRepoAction, { vault: await requireVault(), id });
  revalidatePath("/", "layout");
}

// A repo's build, test and review check commands; empty fields clear them.
export async function saveRepoCommandsServerAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = parseChecksText(String(form.get("checks") ?? ""));

  if ("error" in parsed) {
    return { ok: false, message: parsed.error };
  }

  const input = { vault: await requireVault(), repo: field(form, "repo"), build: field(form, "build"), test: field(form, "test"), checks: parsed.checks };
  const saved = await runConfigAction(saveRepoCommandsAction, input);

  revalidatePath("/", "layout");

  return saved.ok ? { ok: true, message: savedCommandsMessage(saved.value) } : { ok: false, message: saved.error };
}

// Read SQL (user decision 2026-10-12), kept by PowerLoom; which agents read is each agent's own switch.
export async function saveReadSqlAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const enabled = isEnabled(form);
  const saved = await powerloom.PUT("/api/vaults/{vault}/read-sql", { params: { path: { vault: await requireVault() } }, body: { enabled } });
  const result = powerloomResult(saved, enabled ? "Saved. Agents with Read SQL switched on may query the enabled connections." : "Saved. Read SQL is off: no agent queries this vault's databases.");

  revalidatePath("/", "layout");

  return result;
}

export async function addSqlConnectionAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const added = await powerloom.POST("/api/vaults/{vault}/read-sql/connections", {
    params: { path: { vault: await requireVault() } },
    body: { name: field(form, "name"), connectionString: field(form, "connectionString") },
  });

  revalidatePath("/", "layout");

  return added.data ? { ok: true, message: `${added.data.name} added and enabled.` } : powerloomResult(added, "");
}

// Tests the typed string without saving it; the agent-runner signs in with the agents' SQL driver.
export async function testSqlConnectionAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return testSqlConnection({ name: field(form, "name") || null, connectionString: field(form, "connectionString") });
}

export async function testSavedSqlConnectionAction(name: string): Promise<ActionResult> {
  return testSqlConnection({ name, connectionString: null });
}

export async function setSqlConnectionEnabledAction(name: string, enabled: boolean): Promise<void> {
  await powerloom.PUT("/api/vaults/{vault}/read-sql/connections/{name}/enabled", { params: { path: { vault: await requireVault(), name } }, body: { enabled } });
  revalidatePath("/", "layout");
}

export async function removeSqlConnectionAction(name: string): Promise<void> {
  await powerloom.DELETE("/api/vaults/{vault}/read-sql/connections/{name}", { params: { path: { vault: await requireVault(), name } } });
  revalidatePath("/", "layout");
}

async function testSqlConnection(body: { name: string | null; connectionString: string | null }): Promise<ActionResult> {
  const checked = await powerloom.POST("/api/vaults/{vault}/read-sql/test", { params: { path: { vault: await requireVault() } }, body });

  return checked.data ? { ok: checked.data.ok, message: checked.data.message } : powerloomResult(checked, "");
}

// DevHub (user decision 2026-10-13), kept by PowerLoom: the vault's switch, DevHub's URL and token; an empty
// token keeps the saved one, and `useInstallation` forgets both for the DevHub installed with PowerLoom. Each agent's own
// switch is on its Config page.
export async function saveDevHubAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const enabled = isEnabled(form);
  const saved = await powerloom.PUT("/api/vaults/{vault}/devhub", {
    params: { path: { vault: await requireVault() } },
    body: { enabled, url: field(form, "url") || null, token: field(form, "token") || null, buildUnpushedBranches: form.get("buildUnpushedBranches") === "on", useInstallation: form.get("useInstallation") === "on" },
  });
  const result = powerloomResult(saved, enabled ? "Saved. Agents with DevHub switched on may start this vault's services on this PC." : "Saved. DevHub is off: no agent starts services for this vault.");

  revalidatePath("/", "layout");

  return result;
}

// Calls DevHub from the agent-runner with the typed URL and token (the saved ones for empty fields); saves nothing.
export async function testDevHubAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const checked = await powerloom.POST("/api/vaults/{vault}/devhub/test", {
    params: { path: { vault: await requireVault() } },
    body: { url: field(form, "url") || null, token: field(form, "token") || null },
  });

  return checked.data ? { ok: checked.data.ok, message: checked.data.message } : powerloomResult(checked, "");
}

// GitHub (user decision 2026-10-25), kept by PowerLoom: the vault's switch, token and owner; an empty token keeps the
// saved one. Saving asks GitHub who the token is and lists the owner's repos.
export async function saveGitHubAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const enabled = isEnabled(form);
  const saved = await powerloom.PUT("/api/vaults/{vault}/github", {
    params: { path: { vault: await requireVault() } },
    body: { enabled, token: field(form, "token") || null, owner: field(form, "owner") || null },
  });
  const result = powerloomResult(saved, enabled ? "Saved. The owner's repos are being listed below; switch on the ones agents should read." : "Saved. GitHub is off: no repos are listed or cloned with it.");

  revalidatePath("/", "layout");

  return result;
}

// The vault's Confluence switch and fields; an empty token keeps the saved one (the .env token while the vault has none).
export async function saveConfluenceAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const enabled = isEnabled(form);
  const saved = await powerloom.PUT("/api/vaults/{vault}/confluence/connection", {
    params: { path: { vault: await requireVault() } },
    body: { enabled, site: field(form, "site"), email: field(form, "email"), apiToken: field(form, "apiToken") || null },
  });
  const result = powerloomResult(saved, enabled ? "Saved. Linked pages are fetched, and agents with Confluence read them, with this account." : "Saved. Confluence is off for this vault: linked pages are not fetched and its agents' Confluence tools say so.");

  revalidatePath("/", "layout");

  return result;
}

// Asks Confluence with the typed site, account and token (the saved token for an empty field); saves nothing.
export async function testConfluenceAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const checked = await powerloom.POST("/api/vaults/{vault}/confluence/connection/test", {
    params: { path: { vault: await requireVault() } },
    body: { site: field(form, "site"), email: field(form, "email"), apiToken: field(form, "apiToken") || null },
  });

  return checked.data ? { ok: checked.data.ok, message: checked.data.message } : powerloomResult(checked, "");
}

// Asks GitHub with the typed token and owner (the saved ones for empty fields); saves nothing.
export async function testGitHubAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const checked = await powerloom.POST("/api/vaults/{vault}/github/test", {
    params: { path: { vault: await requireVault() } },
    body: { token: field(form, "token") || null, owner: field(form, "owner") || null },
  });

  return checked.data ? { ok: checked.data.ok, message: checked.data.message } : powerloomResult(checked, "");
}

// Settings → Sync → Pull requests → Check now: Azure DevOps and GitHub, whichever the vault has (as on Reviews).
export async function checkPullRequestsAction(): Promise<ActionResult> {
  const checked = messageResult(await runConfigAction(syncPullRequestsAction, { vault: await requireVault() }));

  revalidatePath("/", "layout");

  return checked;
}

export async function syncGitHubAction(): Promise<ActionResult> {
  const queued = await powerloom.POST("/api/vaults/{vault}/github/sync", { params: { path: { vault: await requireVault() } } });

  revalidatePath("/", "layout");

  return powerloomResult(queued, "Fetching the GitHub repos: they show on the Repos page in a few seconds.");
}

// Read Azure (user decisions 2026-10-12/14), kept by PowerLoom: one switch per kind here, and each agent's own
// switches per kind on its Config page.
export async function saveReadAzureKindAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const enabled = isEnabled(form);
  const kind = field(form, "kind");
  const saved = await powerloom.PUT("/api/vaults/{vault}/read-azure/{kind}/enabled", { params: { path: { vault: await requireVault(), kind } }, body: { enabled } });
  const result = powerloomResult(saved, enabled ? "Saved. Agents with this kind's switch on may read its enabled resources." : "Saved. Off: no agent reads this kind for this vault.");

  revalidatePath("/", "layout");

  return result;
}

export async function addAzureResourceAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const added = await powerloom.POST("/api/vaults/{vault}/read-azure/resources", {
    params: { path: { vault: await requireVault() } },
    body: { name: field(form, "name"), kind: field(form, "kind"), target: field(form, "target"), secret: field(form, "secret") },
  });

  revalidatePath("/", "layout");

  return added.data ? { ok: true, message: `${added.data.name} added and enabled.` } : powerloomResult(added, "");
}

export async function saveAzureSubscriptionAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const subscription = field(form, "subscription");
  const saved = await powerloom.PUT("/api/vaults/{vault}/read-azure/subscription", { params: { path: { vault: await requireVault() } }, body: { subscription } });
  const result = powerloomResult(saved, subscription ? `Saved. Tools use ${subscription} unless an agent names a subscription.` : "Saved. No default: agents name a subscription per call.");

  revalidatePath("/", "layout");

  return result;
}

// The user's own sign-in (user decision 2026-10-13): the runner gets Entra's code; the page polls.
export async function startAzureLoginAction(): Promise<{ ok: true; start: AzureLoginStart } | { ok: false; message: string }> {
  const started = await powerloom.POST("/api/vaults/{vault}/read-azure/user-login/start", { params: { path: { vault: await requireVault() } } });

  if (!started.data) {
    return { ok: false, message: powerloomResult(started, "").message };
  }

  return { ok: true, start: { flowId: started.data.flowId, userCode: started.data.userCode, verificationUri: started.data.verificationUri, expiresInSeconds: started.data.expiresInSeconds } };
}

export async function azureLoginStatusAction(flowId: string): Promise<AzureLoginStatus> {
  const status = await powerloom.GET("/api/vaults/{vault}/read-azure/user-login/{flowId}", { params: { path: { vault: await requireVault(), flowId } } });

  if (!status.data) {
    return { status: "failed", error: powerloomResult(status, "").message };
  }

  if (status.data.status === "done") {
    revalidatePath("/", "layout");
  }

  return { status: status.data.status as AzureLoginStatus["status"], error: status.data.error ?? null };
}

export async function signOutAzureAction(): Promise<void> {
  await powerloom.DELETE("/api/vaults/{vault}/read-azure/user-login", { params: { path: { vault: await requireVault() } } });
  revalidatePath("/", "layout");
}

export async function setAzureResourceEnabledAction(name: string, enabled: boolean): Promise<void> {
  await powerloom.PUT("/api/vaults/{vault}/read-azure/resources/{name}/enabled", { params: { path: { vault: await requireVault(), name } }, body: { enabled } });
  revalidatePath("/", "layout");
}

export async function removeAzureResourceAction(name: string): Promise<void> {
  await powerloom.DELETE("/api/vaults/{vault}/read-azure/resources/{name}", { params: { path: { vault: await requireVault(), name } } });
  revalidatePath("/", "layout");
}

// Settings → AI providers (one for the whole PowerLoom): the Claude token, written and never read back.
export async function saveClaudeTokenAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await powerloom.PUT("/api/ai-providers/claude/token", { body: { token: field(form, "token") || null } });
  const result = powerloomResult(saved, "Saved. Agents on Claude models use this token from their next run.");

  revalidatePath("/", "layout");

  return result;
}

export async function removeClaudeTokenAction(): Promise<ActionResult> {
  const removed = await powerloom.DELETE("/api/ai-providers/claude/token");
  const result = powerloomResult(removed, removed.data?.connected ? "Removed. Runs use CLAUDE_CODE_OAUTH_TOKEN from .env again." : "Removed. Claude isn't connected: its agents stop until a token is saved.");

  revalidatePath("/", "layout");

  return result;
}

// Configuration → Agents → Web search, one for the whole PowerLoom: counts from each run's next search.
export async function saveWebSearchAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const enabled = isEnabled(form);
  const saved = await powerloom.PUT("/api/web-search", {
    body: {
      enabled,
      url: field(form, "url") || null,
      language: field(form, "language") || null,
      maxSearchesPerRun: Number(field(form, "maxSearchesPerRun")),
      minSecondsBetweenSearches: Number(field(form, "minSecondsBetweenSearches")),
      cacheHours: Number(field(form, "cacheHours")),
    },
  });
  const result = powerloomResult(saved, enabled ? "Saved. Agents with PowerLoom web switched on get search_web from their next run." : "Saved. Web search is off: agents use only their own search.");

  revalidatePath("/", "layout");

  return result;
}

// Configuration → Agents → Sandbox of the vault: counts from each run's next sandbox and restore. The same command as
// the MCP tool sandbox_saveSettings, so the hosts are checked in one place.
export async function saveSandboxAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const packageHosts = field(form, "packageHosts").split(/[\s,]+/);
  const saved = await runConfigAction(saveSandboxSettingsAction, { vault: await requireVault(), packageHosts, image: field(form, "image") });

  revalidatePath("/", "layout");

  return saved.ok ? { ok: true, message: "Saved. The vault's next sandboxes and restores use it." } : { ok: false, message: saved.error };
}

// Configuration → Agents → Browser of the vault: counts from each run's next browser case. The same command as the MCP
// tool browser_saveSettings, so the origins are checked in one place.
export async function saveBrowserAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const enabled = isEnabled(form);
  const allowedOrigins = field(form, "allowedOrigins").split(/[\s,]+/);
  const saved = await runConfigAction(saveBrowserSettingsAction, { vault: await requireVault(), enabled, allowedOrigins });

  revalidatePath("/", "layout");

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  return { ok: true, message: enabled ? "Saved. Agents with the browser switched on reach these origins from their next case." : "Saved. The browser is off: no agent of this vault gets it." };
}

// Configuration → Data → Work hours of the vault. The same command as the MCP tool workHours_saveSettings.
export async function saveWorkHoursAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const days = form.getAll("days").map(Number);
  const saved = await runConfigAction(saveWorkHoursSettingsAction, { vault: await requireVault(), timeZone: field(form, "timeZone"), days, start: field(form, "start"), end: field(form, "end") });

  revalidatePath("/", "layout");

  return saved.ok ? { ok: true, message: "Saved the work hours." } : { ok: false, message: saved.error };
}

// The app chats open in: "Continue with …" and "Configure with …" follow it.
export async function saveChatAppAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await powerloom.PUT("/api/chats/app", { body: { launcher: field(form, "launcher") } });
  const label = saved.data?.apps.find((app) => app.id === saved.data?.current)?.label ?? "the chosen app";
  const result = powerloomResult(saved, `Saved. Chats open in ${label}.`);

  revalidatePath("/", "layout");

  return result;
}

// Connect Codex (Settings → AI providers): the agent-runner signs in to PowerLoom's own Codex home with a device code.
export async function startCodexLoginAction(): Promise<{ ok: true; start: CodexLoginStart } | { ok: false; message: string }> {
  const started = await powerloom.POST("/api/ai-providers/codex/login");

  return started.data ? { ok: true, start: started.data } : { ok: false, message: powerloomResult(started, "").message };
}

export async function codexLoginStatusAction(): Promise<CodexLoginStatus> {
  const status = await powerloom.GET("/api/ai-providers/codex/login");

  if (!status.data) {
    return { status: "failed", error: powerloomResult(status, "").message, output: "" };
  }

  if (status.data.status === "done") {
    revalidatePath("/", "layout");
  }

  return status.data;
}

export async function cancelCodexLoginAction(): Promise<ActionResult> {
  return powerloomResult(await powerloom.POST("/api/ai-providers/codex/login/cancel"), "Cancelled. Connect Codex starts a new sign-in.");
}

export async function disconnectCodexAction(): Promise<ActionResult> {
  const disconnected = await powerloom.DELETE("/api/ai-providers/codex/login");
  const result = powerloomResult(disconnected, "Disconnected. Agents on Codex models stop until Codex is connected again.");

  revalidatePath("/", "layout");

  return result;
}

// The fallback when the device sign-in fails: the auth.json of a PC where `codex login` worked.
export async function saveCodexLoginFileAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const file = form.get("authJson");
  const authJson = file instanceof File ? await file.text() : "";
  const saved = await powerloom.PUT("/api/ai-providers/codex/login-file", { body: { authJson: authJson || null } });
  const result = powerloomResult(saved, "Saved. Codex is connected with the uploaded login.");

  revalidatePath("/", "layout");

  return result;
}
