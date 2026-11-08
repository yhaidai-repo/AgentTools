"use client";

import { useActionState } from "react";
import type { SensitiveType } from "@powerloom/core";
import { KeptForm, ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveOperationsAction } from "./operationsActions";

type GlobalSensitiveTypesRowProps = {
  /** The PowerLoom-wide types that can be ticked. */
  choices: SensitiveType[];
  /** The ones hidden now (the locked type among them). */
  hidden: SensitiveType[];
  /** Hidden whatever is ticked: shown checked and disabled. */
  locked: SensitiveType;
};

// The PowerLoom-wide sensitive data types: one setting for every vault, with its own Save (the Operations setting
// alwaysHiddenTypes). A disabled checkbox is not posted, so the hidden input keeps the field in the form when only the
// locked type is left.
export function GlobalSensitiveTypesRow({ choices, hidden, locked }: GlobalSensitiveTypesRowProps) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveOperationsAction, null);

  return (
    <KeptForm action={action} className="setting-row">
      <div className="setting-row-label">Always hidden<span className="scope-tag">all vaults</span></div>
      <input type="hidden" name="alwaysHiddenTypes" value={locked} />
      <div className="repo-chips">
        {choices.map((type) => (
          <label key={type} className="inline">
            <input type="checkbox" name="alwaysHiddenTypes" value={type} defaultChecked={hidden.includes(type)} disabled={type === locked} />
            {type}
            {type === locked && <small>always hidden</small>}
          </label>
        ))}
      </div>
      <ResultLine result={result} />
      <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
    </KeptForm>
  );
}
