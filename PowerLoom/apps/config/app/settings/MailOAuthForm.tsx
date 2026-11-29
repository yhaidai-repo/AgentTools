"use client";

import { useActionState } from "react";
import { ExternalLink, KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { MailValues } from "@/lib/mailSettings";
import { saveMailOAuthAction } from "./mailActions";
import { OAuthClientSection } from "./OAuthClientSection";

// The Microsoft Entra app this install registered for Microsoft 365 (plan AD, user decision 2026-11-12). The secret is written, never shown
// again; an empty field keeps the saved one. Gmail has no app here: it signs in with the Google account's client (user decision 2026-11-29).
export function MailOAuthForm({ values }: { values: MailValues }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveMailOAuthAction, null);
  const oauth = values.oAuth;

  return (
    <KeptForm action={action} clearOn={result}>
      <div className="settings-body oauth-body">
        <OAuthClientSection isSet={oauth.microsoftClientId.length > 0 && oauth.hasMicrosoftSecret} isSaving={isSaving} result={result}>
          <MicrosoftGuide redirectUri={values.redirectUri} />
          <div className="field-grid">
            <label className="field"><span>Microsoft application (client) ID</span><input name="microsoftClientId" defaultValue={oauth.microsoftClientId} autoComplete="off" /></label>
            <label className="field"><span>Microsoft client secret<small>{oauth.hasMicrosoftSecret ? "set; type a new one to replace it" : "the secret's value"}</small></span><input name="microsoftClientSecret" type="password" autoComplete="new-password" placeholder={oauth.hasMicrosoftSecret ? "•••••••• unchanged" : ""} /></label>
            <label className="field"><span>Microsoft tenant<small>a directory id or domain, or common for any account</small></span><input name="microsoftTenant" defaultValue={oauth.microsoftTenant} placeholder="common" autoComplete="off" /></label>
          </div>
        </OAuthClientSection>
      </div>
    </KeptForm>
  );
}

// Folded until wanted, as Google Drive's: the address the app must list, what to register, and where the full guide is.
function MicrosoftGuide({ redirectUri }: { redirectUri: string }) {
  return (
    <details className="hint">
      <summary>Setup guide</summary>
      <ol>
        <li>Redirect address the app must list: {redirectUri ? <code>{redirectUri}</code> : <>not known yet: set <code>Mail__PublicBaseUrl</code> on the PowerLoom service (for example <code>http://localhost:8080</code>)</>}.</li>
        <li>
          In the <ExternalLink href="https://entra.microsoft.com">Entra admin center</ExternalLink> register an app with a Web redirect, add the delegated Graph permission <code>Mail.Read</code>, and create a client secret (copy its value).
        </li>
        <li>Enter the ID and secret here, save, then add a mailbox below and sign in. Mailboxes are read only. Full guide: <code>docs/mail-sync.md</code>.</li>
      </ol>
    </details>
  );
}
