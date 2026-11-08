"use client";

import { useActionState } from "react";
import type { SensitiveSettings, SensitiveType } from "@powerloom/core";
import { KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveSensitiveAction } from "./actions";
import { GlobalSensitiveTypesRow } from "./GlobalSensitiveTypesRow";

type SensitiveDataFormProps = {
  settings: SensitiveSettings;
  /** The PowerLoom-wide types that can be ticked, the ones hidden now, and the one that is always hidden. */
  globalChoices: SensitiveType[];
  globalHidden: SensitiveType[];
  lockedType: SensitiveType;
  /** What a vault can add on top. */
  optionalTypes: SensitiveType[];
};

// Settings → Data access → Sensitive data: the PowerLoom-wide types (one row for every vault, secrets locked on), then the
// types this vault hides on top of them.
export function SensitiveDataForm({ settings, globalChoices, globalHidden, lockedType, optionalTypes }: SensitiveDataFormProps) {
  return (
    <section className="panel settings-card">
      <SettingsHead title="Sensitive data" description="Hidden in agents' screenshots and GIFs. The first row is for every vault; secrets is always hidden. Tick below what this vault hides on top." />
      <div className="settings-body">
        <GlobalSensitiveTypesRow choices={globalChoices} hidden={globalHidden} locked={lockedType} />
        <VaultSensitiveTypesRow settings={settings} optionalTypes={optionalTypes} />
      </div>
    </section>
  );
}

function VaultSensitiveTypesRow({ settings, optionalTypes }: { settings: SensitiveSettings; optionalTypes: SensitiveType[] }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveSensitiveAction, null);

  return (
    <KeptForm action={action} clearOn={result} className="setting-row">
      <div className="setting-row-label">Hidden on top<span className="scope-tag">this vault</span></div>
      <div className="repo-chips">
        {optionalTypes.map((type) => (
          <label key={type} className="inline"><input type="checkbox" name="additionalTypes" value={type} defaultChecked={settings.additionalTypes.includes(type)} />{type.toUpperCase()}</label>
        ))}
      </div>
      <ResultLine result={result} />
      <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
    </KeptForm>
  );
}
