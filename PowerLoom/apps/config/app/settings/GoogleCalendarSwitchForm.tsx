"use client";

import { useActionState } from "react";
import { ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveGoogleCalendarAction } from "./googleCalendarActions";

// Google Calendar's head: its switch saves as soon as it flips.
export function GoogleCalendarSwitchForm({ enabled }: { enabled: boolean }) {
  const [result, action] = useActionState<ActionResult | null, FormData>(saveGoogleCalendarAction, null);

  return (
    <form action={action}>
      <SettingsHead key={String(enabled)} title="Google Calendar" description="A calendar named PowerLoom shows the planned work: your own stages as busy time, agent work and results as free time. Of your main calendar only the busy times are read, never titles." enabled={enabled} onToggle={(event) => event.currentTarget.form?.requestSubmit()} />
      {result && !result.ok && <p className="settings-body"><ResultLine result={result} /></p>}
    </form>
  );
}
