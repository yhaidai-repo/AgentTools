"use client";

import { useActionState } from "react";
import type { SensitiveSettings, SensitiveType } from "@powerloom/core";
import { KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveSensitiveTypesAction } from "./sensitiveActions";

type SensitiveDataFormProps = {
  settings: SensitiveSettings;
  /** The PowerLoom-wide types that can be ticked, the ones hidden now, and the one that is always hidden. */
  globalChoices: SensitiveType[];
  globalHidden: SensitiveType[];
  lockedType: SensitiveType;
  /** What a vault can add on top. */
  optionalTypes: SensitiveType[];
};

// Settings → Data access → Sensitive data: one row and one Save for every type (user decision 2026-11-09). The
// PowerLoom-wide types (the Operations setting alwaysHiddenTypes, secrets locked on) and the ones this vault adds on top
// (tagged "this vault") are still two settings; the action saves both. A disabled checkbox is not posted, so the hidden
// input keeps the locked type in the form.
export function SensitiveDataForm({ settings, globalChoices, globalHidden, lockedType, optionalTypes }: SensitiveDataFormProps) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveSensitiveTypesAction, null);

  return (
    <section className="panel settings-card">
      <SettingsHead title="Sensitive data" description="Hidden in agents' screenshots and GIFs; secrets is always hidden." />
      <div className="settings-body">
        <KeptForm action={action} className="setting-row">
          <div className="setting-row-label">Hidden</div>
          <input type="hidden" name="alwaysHiddenTypes" value={lockedType} />
          <div className="repo-chips">
            {globalChoices.map((type) => <GlobalTypeCheck key={type} type={type} checked={globalHidden.includes(type)} locked={type === lockedType} />)}
            {optionalTypes.map((type) => <VaultTypeCheck key={type} type={type} checked={settings.additionalTypes.includes(type)} />)}
          </div>
          <ResultLine result={result} />
          <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
        </KeptForm>
      </div>
    </section>
  );
}

function GlobalTypeCheck({ type, checked, locked }: { type: SensitiveType; checked: boolean; locked: boolean }) {
  return (
    <label className="inline">
      <input type="checkbox" name="alwaysHiddenTypes" value={type} defaultChecked={checked} disabled={locked} />
      {type}
      {locked && <small>always hidden</small>}
    </label>
  );
}

function VaultTypeCheck({ type, checked }: { type: SensitiveType; checked: boolean }) {
  return (
    <label className="inline">
      <input type="checkbox" name="additionalTypes" value={type} defaultChecked={checked} />
      {type.toUpperCase()}
      <span className="scope-tag">this vault</span>
    </label>
  );
}
