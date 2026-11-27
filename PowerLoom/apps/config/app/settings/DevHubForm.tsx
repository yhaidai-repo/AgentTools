"use client";

import { useActionState } from "react";
import { ExternalLink, ResultLine, SettingsHead, KeptForm } from "@powerloom/ui";
import type { DevHubView } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { saveDevHubAction, testDevHubAction } from "./actions";

// DevHub (user decision 2026-10-13): agents start chains of this vault's services on this PC through DevHub
// (DevHub). The token is written, never shown again; an empty token field keeps the saved one. Once one is saved, the
// card links to DevHub's own UI (user request 2026-10-14). A vault without a URL and token of its own uses the DevHub
// installed with PowerLoom, if any (user decision 2026-11-27).
export function DevHubForm({ values }: { values: DevHubView }) {
  const [saveResult, saveAction, isSaving] = useActionState<ActionResult | null, FormData>(saveDevHubAction, null);
  const [testResult, testAction, isTesting] = useActionState<ActionResult | null, FormData>(testDevHubAction, null);

  return (
    <KeptForm action={saveAction} actions={{ test: testAction }} clearOn={saveResult} className="panel settings-card">
      <SettingsHead title="DevHub" description="Agents with DevHub switched on may start, inspect and stop this vault's services on this PC. One stack at a time; a run's stack stops when the run ends. Service logs go to the model provider." enabled={values.enabled} />
      <div className="settings-body">
        <DevHubSource values={values} />
        {/* Keyed by what is saved: after a save that forgets the vault's own values, the fields must not keep them. */}
        <div className="field-grid">
          <label className="field"><span>DevHub URL<small>as the agent-runner reaches it</small></span><input key={values.ownUrl} name="url" defaultValue={values.ownUrl} placeholder={values.url} /></label>
          <label className="field"><span>Token<small>the dev-secrets value dev-hub-token{tokenNote(values)}</small></span><input key={String(values.hasOwnToken)} name="token" type="password" autoComplete="new-password" placeholder={tokenPlaceholder(values)} /></label>
        </div>
        <label className="inline"><input type="checkbox" name="buildUnpushedBranches" defaultChecked={values.buildUnpushedBranches} />Build unpushed PowerLoom branches on this PC</label>
        <p className="hint">Off by default. When on, an agent's <code>start_stack</code> of a branch that only PowerLoom's runner has (not pushed) sends that branch's commits to DevHub, which builds them from its own clone under the stack's folder; your checkouts are never written. A branch that changes control or build files (<code>*.targets</code>, <code>Directory.Build.*</code>, package scripts, feeds, agent settings) is refused until a person approves that commit in the task PowerLoom creates. Approved branch code still runs on this PC with your rights.</p>
      </div>
      <div className="settings-foot">
        <ResultLine result={saveResult ?? testResult} />
        {values.hasToken && <ExternalLink className="button secondary" href={browserUrl(values.url)} title="Sign in there with the same token">Open DevHub ↗</ExternalLink>}
        <button type="submit" data-action="test" disabled={isTesting} className="secondary">{isTesting ? "Testing…" : "Test DevHub"}</button>
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}

// Where the vault's DevHub comes from: the installation's, the vault's own over it (with the way back), or one a person runs.
function DevHubSource({ values }: { values: DevHubView }) {
  if (values.usesInstallation && !values.enabled) {
    return <p className="hint">Switched off for this vault. Switch it on to use the DevHub installed with PowerLoom at <code>{values.url}</code> and its token.</p>;
  }

  if (values.usesInstallation) {
    return <p className="hint">Uses the DevHub installed with PowerLoom at <code>{values.url}</code> and its token. Type a URL or token to use another one for this vault, or switch DevHub off.</p>;
  }

  if (values.installationUrl) {
    return <label className="inline"><input type="checkbox" name="useInstallation" />Use the DevHub installed with PowerLoom (<code>{values.installationUrl}</code>) and forget this vault&apos;s own URL and token</label>;
  }

  return <p className="hint">Runs on Windows: <code>DevHub/Start-DevHub.ps1</code> in the AgentTools repo, or install it with <code>scripts/install.ps1</code> (<code>devhub</code> in -Apps).</p>;
}

function tokenNote(values: DevHubView): string {
  if (values.hasOwnToken) {
    return " · set; type a new one to replace it";
  }

  return values.usesInstallation ? " · from the installation" : "";
}

function tokenPlaceholder(values: DevHubView): string {
  if (values.hasOwnToken) {
    return "•••••••• unchanged";
  }

  return values.usesInstallation ? "•••••••• from the installation" : "";
}

// The saved URL is the agent-runner's, from inside Docker; DevHub listens on this PC's loopback address only, which is
// where the browser reaches it.
function browserUrl(url: string): string {
  try {
    const parsed = new URL(url);

    if (parsed.hostname === "host.docker.internal") {
      parsed.hostname = "127.0.0.1";
    }

    return parsed.toString();
  } catch {
    return url;
  }
}
