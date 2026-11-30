"use client";

import { useActionState } from "react";
import type { ActionResult } from "@powerloom/ui";
import type { GoogleCalendarValues } from "@/models/GoogleCalendarValues";
import { CalendarStatusLines } from "./CalendarStatusLines";
import { CreateCalendarRow } from "./CreateCalendarRow";
import { createGoogleCalendarAction } from "./googleCalendarActions";

// Whether Calendar can be used, whether the PowerLoom calendar is there, and how the last write to it went.
export function GoogleCalendarStatus({ values }: { values: GoogleCalendarValues }) {
  const [result, action, isCreating] = useActionState<ActionResult | null>(createGoogleCalendarAction, null);
  const isUsable = values.enabled && values.signIn === "withCalendar";

  return (
    <div className="settings-body">
      <CalendarStatusLines values={values} />
      {isUsable && (
        <form action={action}>
          <CreateCalendarRow result={result} isCreating={isCreating} hasCalendar={values.hasCalendar} />
        </form>
      )}
    </div>
  );
}
