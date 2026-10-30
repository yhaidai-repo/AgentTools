"use client";

import { useActionState } from "react";
import type { BrowserSettings } from "@powerloom/core";
import { KeptForm } from "@/components/KeptForm";
import { ResultLine } from "@/components/ResultLine";
import { SettingsHead } from "@/components/SettingsHead";
import type { ActionResult } from "@/models/ActionResult";
import { saveBrowserAction } from "./actions";

// Settings → Data access → Browser (docs/browser-service.md, user decision 2026-10-30): PowerLoom's own headless
// browser for this vault's agents, and the origins it may reach through the egress proxy. Which agents get it is each
// agent's own switch.
export function BrowserForm({ settings }: { settings: BrowserSettings }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveBrowserAction, null);

  return (
    <KeptForm action={action} clearOn={result} className="panel settings-card">
      <SettingsHead title="Browser" description="Agents with the browser switched on drive a recorded headless browser (video, trace, screenshots) and send API calls with http_request, only to the origins listed here. Pages they see go to the model provider; secrets are typed from DevHub and never shown." enabled={settings.enabled} />
      <div className="settings-body">
        <div className="field-grid">
          <label className="field"><span>Allowed origins<small>one per line, http(s)://host:port; localhost is this PC, http://web:3000 is PowerLoom</small></span><textarea name="allowedOrigins" rows={5} defaultValue={settings.allowedOrigins.join("\n")} placeholder={"http://localhost:5000\nhttps://localhost:5001"} /></label>
        </div>
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
