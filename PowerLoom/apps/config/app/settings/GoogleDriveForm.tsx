"use client";

import { useActionState } from "react";
import { KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { GoogleDriveValues } from "@/models/GoogleDriveValues";
import { saveGoogleDriveAction } from "./googleDriveActions";
import { OAuthClientSection } from "./OAuthClientSection";

// The user's own Google OAuth client (user decision 2026-10-25: sign in with Google; 2026-11-29: Gmail mailboxes use it too). The secret is
// written, never shown again; an empty field keeps the saved one. The switch is its own form (GoogleDriveSwitchForm); this Save sends it as it is.
export function GoogleDriveForm({ values }: { values: GoogleDriveValues }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveGoogleDriveAction, null);

  return (
    <KeptForm action={action} clearOn={result}>
      {values.enabled && <input type="hidden" name="enabled" value="on" />}
      <div className="settings-body oauth-body">
        <OAuthClientSection isSet={values.clientId.length > 0 && values.hasClientSecret} isSaving={isSaving} result={result}>
          <details className="hint">
            <summary>Create the OAuth client (once)</summary>
            <ol>
              <li>Google Cloud console: a project, then APIs &amp; Services → enable the Google Drive API, the Google Calendar API and, for Gmail mailboxes, the Gmail API.</li>
              <li>OAuth consent screen: External, your account as a test user; add the scopes <code>drive.readonly</code>, <code>calendar.app.created</code> and <code>calendar.events.freebusy</code>, and <code>gmail.readonly</code> for Gmail mailboxes; then publish it (In production).</li>
              <li>Credentials → Create credentials → OAuth client ID → Desktop app; copy its client ID and secret here.</li>
            </ol>
          </details>
          <div className="field-grid">
            <label className="field"><span>Client ID<small>…apps.googleusercontent.com</small></span><input name="clientId" defaultValue={values.clientId} autoComplete="off" /></label>
            <label className="field"><span>Client secret<small>{values.hasClientSecret ? "set; type a new one to replace it" : "GOCSPX-…"}</small></span><input name="clientSecret" type="password" autoComplete="new-password" placeholder={values.hasClientSecret ? "•••••••• unchanged" : ""} /></label>
          </div>
          <p className="hint">While the OAuth consent screen is in Testing, Google may end the sign-in after 7 days: publish it (In production).</p>
        </OAuthClientSection>
      </div>
    </KeptForm>
  );
}
