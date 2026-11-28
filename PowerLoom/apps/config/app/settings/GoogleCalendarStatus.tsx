"use client";

import { useActionState } from "react";
import { LocalTime, ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { CalendarPush } from "@powerloom/core";
import type { GoogleCalendarValues } from "@/models/GoogleCalendarValues";
import { createGoogleCalendarAction } from "./googleCalendarActions";

const SIGN_IN_LINES: Record<GoogleCalendarValues["signIn"], string> = {
  none: "Sign in with Google above to use the calendar.",
  withoutCalendar: "Sign in again and allow both calendar permissions: this sign-in doesn't allow Calendar.",
  withCalendar: "Signed in with Calendar allowed.",
};

// Whether Calendar can be used, whether the PowerLoom calendar is there, and how the last write to it went.
export function GoogleCalendarStatus({ values }: { values: GoogleCalendarValues }) {
  const [result, action, isCreating] = useActionState<ActionResult | null>(createGoogleCalendarAction, null);
  const isUsable = values.enabled && values.signIn === "withCalendar";

  return (
    <div className="settings-body">
      <p className="hint">{SIGN_IN_LINES[values.signIn]}</p>
      <p className="hint">{values.hasCalendar ? "PowerLoom calendar: created." : "PowerLoom calendar: not created yet."}</p>
      <LastPushLine push={values.lastPush} />
      {isUsable && (
        <form action={action} className="actions">
          <button type="submit" className="secondary" disabled={isCreating}>{isCreating ? "Creating…" : "Create calendar now"}</button>
          <ResultLine result={result} />
        </form>
      )}
    </div>
  );
}

function LastPushLine({ push }: { push: CalendarPush | null }) {
  if (!push) {
    return <p className="hint">No schedule written to it yet.</p>;
  }

  if (push.ok) {
    return <p className="hint">Schedule last written <LocalTime date={push.at} />.</p>;
  }

  return (
    <details className="hint">
      <summary><span className="result-error">Writing the schedule failed <LocalTime date={push.at} /></span></summary>
      <p>{push.error}</p>
    </details>
  );
}
