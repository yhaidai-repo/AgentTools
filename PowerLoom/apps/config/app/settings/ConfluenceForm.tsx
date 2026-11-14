"use client";

import { useActionState } from "react";
import { KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { ConfluenceValues } from "@/models/ConfluenceValues";
import { saveConfluenceAction, testConfluenceAction } from "./actions";

// The vault's Confluence integration (user decision 2026-11-09, like Azure DevOps): the pages linked from its PBIs and the
// agents' Confluence tools use this account, read-only. The token is written, never shown again; an empty token field keeps
// the saved one.
export function ConfluenceForm({ values }: { values: ConfluenceValues }) {
  const [saveResult, saveAction, isSaving] = useActionState<ActionResult | null, FormData>(saveConfluenceAction, null);
  const [testResult, testAction, isTesting] = useActionState<ActionResult | null, FormData>(testConfluenceAction, null);

  return (
    <KeptForm action={saveAction} actions={{ test: testAction }} clearOn={saveResult} className="panel settings-card">
      <SettingsHead title="Confluence" description="The pages linked from this vault's PBIs are fetched with one Atlassian account, read-only, and agents with Confluence read and search pages with it." enabled={values.enabled} />
      <div className="settings-body">
        {values.usesFallback && <p className="hint">This vault has no Confluence settings of its own yet: the PowerLoom-wide account from .env applies until you save here.</p>}
        <div className="field-grid">
          <label className="field"><span>Site<small>the one trusted https address pages are fetched from</small></span><input name="site" type="url" defaultValue={values.site} placeholder="https://example.atlassian.net" /></label>
          <label className="field"><span>Account email<small>the Atlassian account the API token belongs to</small></span><input name="email" type="email" defaultValue={values.email} placeholder="name@company.com" /></label>
          <label className="field"><span>API token<small>{values.hasToken ? `set${values.usesFallback ? " (in .env)" : ""}; type a new one to replace it` : "id.atlassian.com → Security → API tokens"}</small></span><input name="apiToken" type="password" autoComplete="new-password" placeholder={values.hasToken ? "•••••••• unchanged" : ""} /></label>
        </div>
      </div>
      <div className="settings-foot">
        <ResultLine result={saveResult ?? testResult} />
        <button type="submit" data-action="test" disabled={isTesting} className="secondary">{isTesting ? "Testing…" : "Test connection"}</button>
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
