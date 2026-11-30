import React from "react";
import { LocalTime } from "@powerloom/ui";
import type { CalendarPush } from "@powerloom/core";
import type { GoogleCalendarValues } from "@/models/GoogleCalendarValues";

const SIGN_IN_LINES: Record<GoogleCalendarValues["signIn"], string> = {
  none: "Sign in with Google above to use the calendar.",
  withoutCalendar: "Sign in again and allow both calendar permissions: this sign-in doesn't allow Calendar.",
  withCalendar: "Signed in with Calendar allowed.",
};

// The card's state as one tight block of normal text; the muted hint style stays for real hints.
export function CalendarStatusLines({ values }: { values: GoogleCalendarValues }) {
  return (
    <div className="status-lines">
      <p>{SIGN_IN_LINES[values.signIn]}</p>
      <p>{values.hasCalendar ? "PowerLoom calendar: created." : "PowerLoom calendar: not created yet."}</p>
      <LastPushLine push={values.lastPush} />
    </div>
  );
}

function LastPushLine({ push }: { push: CalendarPush | null }) {
  if (!push) {
    return <p>No schedule written to it yet.</p>;
  }

  if (push.ok) {
    return <p>Schedule last written <LocalTime date={push.at} />.</p>;
  }

  return (
    <details>
      <summary><span className="result-error">Writing the schedule failed <LocalTime date={push.at} /></span></summary>
      <p>{push.error}</p>
    </details>
  );
}
