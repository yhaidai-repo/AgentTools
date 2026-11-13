"use client";

import { useActionState } from "react";
import { ExternalLink, KeptForm, ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { MailValues } from "@/lib/mailSettings";
import { saveMailOAuthAction } from "./mailActions";

// The OAuth apps this install registered (plan AD, user decision 2026-11-12): a Google Cloud OAuth client for Gmail and a Microsoft
// Entra app for Microsoft 365. The secrets are written, never shown again; an empty field keeps the saved one.
export function MailOAuthForm({ values }: { values: MailValues }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveMailOAuthAction, null);
  const oauth = values.oAuth;

  return (
    <KeptForm action={action} clearOn={result}>
      <div className="settings-body">
        <MailSetupGuide redirectUri={values.redirectUri} />
        <div className="field-grid">
          <label className="field"><span>Google client ID<small>…apps.googleusercontent.com</small></span><input name="googleClientId" defaultValue={oauth.googleClientId} autoComplete="off" /></label>
          <label className="field"><span>Google client secret<small>{oauth.hasGoogleSecret ? "set; type a new one to replace it" : "GOCSPX-…"}</small></span><input name="googleClientSecret" type="password" autoComplete="off" placeholder={oauth.hasGoogleSecret ? "•••••••• unchanged" : ""} /></label>
          <label className="field"><span>Microsoft application (client) ID</span><input name="microsoftClientId" defaultValue={oauth.microsoftClientId} autoComplete="off" /></label>
          <label className="field"><span>Microsoft client secret<small>{oauth.hasMicrosoftSecret ? "set; type a new one to replace it" : "the secret's value"}</small></span><input name="microsoftClientSecret" type="password" autoComplete="off" placeholder={oauth.hasMicrosoftSecret ? "•••••••• unchanged" : ""} /></label>
          <label className="field"><span>Microsoft tenant<small>a directory id or domain, or common for any account</small></span><input name="microsoftTenant" defaultValue={oauth.microsoftTenant} placeholder="common" autoComplete="off" /></label>
        </div>
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save OAuth apps"}</button>
      </div>
    </KeptForm>
  );
}

// Folded until wanted, as Google Drive's: what to register at Google and Microsoft, and the address both must list.
function MailSetupGuide({ redirectUri }: { redirectUri: string }) {
  return (
    <details className="hint">
      <summary>Setup guide (once per provider; IMAP needs none)</summary>
      <ol>
        <li>Redirect address both apps must list: {redirectUri ? <code>{redirectUri}</code> : <>not known yet: set <code>Mail__PublicBaseUrl</code> on the PowerLoom service (for example <code>http://localhost:8080</code>)</>}.</li>
        <li>
          Google: in the <ExternalLink href="https://console.cloud.google.com/apis/credentials">Google Cloud console</ExternalLink> enable the Gmail API, set up the consent screen with the scope <code>gmail.readonly</code>, and create an OAuth client ID of type Web application. A Testing app&apos;s sign-in ends after 7 days: publish it (In production).
        </li>
        <li>
          Microsoft: in the <ExternalLink href="https://entra.microsoft.com">Entra admin center</ExternalLink> register an app with a Web redirect, add the delegated Graph permission <code>Mail.Read</code>, and create a client secret (copy its value).
        </li>
        <li>Enter the IDs and secrets here, save, then add a mailbox below and sign in. Mailboxes are read only. Full guide: <code>docs/mail-sync.md</code>.</li>
      </ol>
    </details>
  );
}
