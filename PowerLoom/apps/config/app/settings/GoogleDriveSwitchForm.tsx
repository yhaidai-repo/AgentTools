"use client";

import { useActionState } from "react";
import { ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { GoogleDriveValues } from "@/models/GoogleDriveValues";
import { saveGoogleDriveAction } from "./googleDriveActions";

// Google Drive's head: its switch saves as soon as it flips, with the saved client ID and no secret, so a flip never changes the
// client or signs Drive out (PowerLoom drops the sign-in when the client ID changes).
export function GoogleDriveSwitchForm({ values }: { values: GoogleDriveValues }) {
  const [result, action] = useActionState<ActionResult | null, FormData>(saveGoogleDriveAction, null);

  return (
    <form action={action}>
      <input type="hidden" name="clientId" value={values.clientId} />
      <SettingsHead key={String(values.enabled)} title="Google Drive" description="Agents with Google Drive switched on may search and read files in the folders below, and nothing else of the Drive. Read-only: the sign-in allows only reading Drive." enabled={values.enabled} onToggle={(event) => event.currentTarget.form?.requestSubmit()} />
      {result && !result.ok && <p className="settings-body"><ResultLine result={result} /></p>}
    </form>
  );
}
