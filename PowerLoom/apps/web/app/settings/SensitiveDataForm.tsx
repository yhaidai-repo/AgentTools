"use client";

import { useActionState } from "react";
import type { SensitiveSettings, SensitiveType } from "@powerloom/core";
import { KeptForm } from "@/components/KeptForm";
import { ResultLine } from "@/components/ResultLine";
import { SettingsHead } from "@/components/SettingsHead";
import type { ActionResult } from "@/models/ActionResult";
import { saveSensitiveAction } from "./actions";

// Settings → Data access → Sensitive data: the types this vault hides in screenshots and GIFs on top of the global ones,
// which no setting turns off.
export function SensitiveDataForm({ settings, globalTypes, optionalTypes }: { settings: SensitiveSettings; globalTypes: SensitiveType[]; optionalTypes: SensitiveType[] }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveSensitiveAction, null);

  return (
    <KeptForm action={action} clearOn={result} className="panel settings-card">
      <SettingsHead title="Sensitive data" description={`Always hidden: ${globalTypes.join(", ")}. Tick what this vault hides on top.`} />
      <div className="settings-body">
        {optionalTypes.map((type) => (
          <label key={type} className="field"><span>{type.toUpperCase()}</span><input type="checkbox" name="additionalTypes" value={type} defaultChecked={settings.additionalTypes.includes(type)} /></label>
        ))}
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
