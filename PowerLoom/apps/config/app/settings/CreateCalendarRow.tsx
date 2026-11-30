import React from "react";
import { ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";

// "Create calendar now": a one-line button, and its answer on its own line below, wrapping like any text.
export function CreateCalendarRow({ result, isCreating }: { result: ActionResult | null; isCreating: boolean }) {
  return (
    <>
      <div className="actions">
        <button type="submit" className="secondary" disabled={isCreating}>{isCreating ? "Creating…" : "Create calendar now"}</button>
      </div>
      {result && <p className="action-answer"><ResultLine result={result} /></p>}
    </>
  );
}
