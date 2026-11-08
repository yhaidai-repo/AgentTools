"use client";

import { useActionState } from "react";
import type { SensitiveSettings, SensitiveType } from "@powerloom/core";
import { KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveSensitiveAction } from "./actions";

// Settings → Data access → Sensitive data: the types this vault hides in screenshots and GIFs on top of the global ones,
// which no setting turns off.
export function SensitiveDataForm({ settings, globalTypes, optionalTypes }: { settings: SensitiveSettings; globalTypes: SensitiveType[]; optionalTypes: SensitiveType[] }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveSensitiveAction, null);

  return (
    <KeptForm action={action} clearOn={result} className="panel settings-card">
      <SettingsHead title="Sensitive data" description={`Always hidden: ${globalTypes.join(", ")}. Tick what this vault hides on top.`} />
      <div className="settings-body">
        <div className="repo-chips">
          {optionalTypes.map((type) => (
            <label key={type} className="inline"><input type="checkbox" name="additionalTypes" value={type} defaultChecked={settings.additionalTypes.includes(type)} />{type.toUpperCase()}</label>
          ))}
        </div>
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
