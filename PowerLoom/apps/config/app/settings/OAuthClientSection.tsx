import type { ReactNode } from "react";
import { ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";

// An OAuth client's guide and fields, folded on one line once its ID and secret are saved (user decision 2026-11-14), with
// the form's Save at the line's end so no divider splits the card; open while either is missing.
export function OAuthClientSection({ isSet, isSaving, result, children }: { isSet: boolean; isSaving: boolean; result: ActionResult | null; children: ReactNode }) {
  return (
    <div className="oauth-client">
      <details open={!isSet}>
        <summary>OAuth client <small>{isSet ? "set" : "not set"}</small></summary>
        <div className="oauth-client-fields">{children}</div>
      </details>
      <span className="oauth-client-save">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </span>
    </div>
  );
}
