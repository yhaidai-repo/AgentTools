"use client";

import { useActionState, useState } from "react";
import type { ChangeEvent } from "react";
import { ResultLine, SettingsHead, KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { adoStatusLine, isAdoConnected } from "@/lib/adoStatusLine";
import { ADO_DESCRIPTION } from "@/lib/integrationDescriptions";
import type { AdoIntegrationValues } from "@/models/AdoIntegrationValues";
import { saveAdoIntegration, testConnection } from "./actions";

// The vault's Azure DevOps integration (user decision 2026-10-06): PBI sync, mail sync and pull request sync exist only
// while it is on. The token is written, never shown again; an empty token field keeps the saved one.
export function AdoIntegrationForm({ values }: { values: AdoIntegrationValues }) {
  const [saveResult, saveAction, isSaving] = useActionState<ActionResult | null, FormData>(saveAdoIntegration, null);
  const [testResult, testAction, isTesting] = useActionState<ActionResult | null, FormData>(testConnection, null);

  const [typedEnabled, setTypedEnabled] = useState(values.enabled);
  const [hiddenResult, setHiddenResult] = useState<ActionResult | null>(null);
  const shownResult = saveResult ?? testResult;

  function onToggle(event: ChangeEvent<HTMLInputElement>) {
    setTypedEnabled(event.target.checked);
    setHiddenResult(shownResult);
  }

  return (
    <KeptForm action={saveAction} actions={{ test: testAction }} clearOn={saveResult} className="panel settings-card">
      <SettingsHead title="Azure DevOps" description={ADO_DESCRIPTION} enabled={values.enabled} onToggle={onToggle} />
      <div className="settings-body">
        <input type="hidden" name="hasPat" value={String(values.hasPat)} />
        <p className={isAdoConnected(values) ? "hint" : "hint text-warn"}>{adoStatusLine(values, typedEnabled)}</p>
        <div className="field-grid">
        <label className="field"><span>Organization URL</span><input name="orgUrl" defaultValue={values.orgUrl} placeholder="https://dev.azure.com/org" /></label>
        <label className="field"><span>Project</span><input name="project" defaultValue={values.project} /></label>
        <label className="field"><span>Team<small>for sprints</small></span><input name="team" defaultValue={values.team} /></label>
        <label className="field"><span>Assigned to<small>only their PBIs, and the PRs they review</small></span><input name="user" defaultValue={values.user} placeholder="name@company.com" /></label>
        <label className="field"><span>Personal access token<small>Work Items Read, Code Read{values.hasPat ? " · set; type a new one to replace it" : ""}</small></span><input name="pat" type="password" autoComplete="new-password" placeholder={values.hasPat ? "•••••••• unchanged" : ""} /></label>
        </div>
      </div>
      <div className="settings-foot">
        <ResultLine result={shownResult === hiddenResult ? null : shownResult} />
        <button type="submit" data-action="test" disabled={isTesting} className="secondary">{isTesting ? "Testing…" : "Test connection"}</button>
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
