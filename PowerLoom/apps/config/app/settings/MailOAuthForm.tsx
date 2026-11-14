"use client";

import { useActionState, type ReactNode } from "react";
import { ExternalLink, KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { MailValues } from "@/lib/mailSettings";
import { saveMailOAuthAction } from "./mailActions";
import { OAuthClientSection } from "./OAuthClientSection";

// The OAuth app this install registered for one provider (plan AD, user decision 2026-11-12): a Google Cloud OAuth client for Gmail, a
// Microsoft Entra app for Microsoft 365. The secret is written, never shown again; an empty field keeps the saved one. PowerLoom's save
// takes both apps, so the other provider's id and tenant ride along unchanged (its secret stays: left out means keep).
export function MailOAuthForm({ provider, values }: { provider: "gmail" | "microsoft365"; values: MailValues }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveMailOAuthAction, null);
  const oauth = values.oAuth;

  return (
    <KeptForm action={action} clearOn={result}>
      <div className="settings-body oauth-body">
        <OAuthClientSection isSet={isClientSet(provider, values)} isSaving={isSaving} result={result}>
          {provider === "gmail" ? <GoogleGuide redirectUri={values.redirectUri} /> : <MicrosoftGuide redirectUri={values.redirectUri} />}
          <div className="field-grid">
            {provider === "gmail" ? (
              <>
                <input type="hidden" name="microsoftClientId" value={oauth.microsoftClientId} />
                <input type="hidden" name="microsoftTenant" value={oauth.microsoftTenant} />
                <label className="field"><span>Google client ID<small>…apps.googleusercontent.com</small></span><input name="googleClientId" defaultValue={oauth.googleClientId} autoComplete="off" /></label>
                <label className="field"><span>Google client secret<small>{oauth.hasGoogleSecret ? "set; type a new one to replace it" : "GOCSPX-…"}</small></span><input name="googleClientSecret" type="password" autoComplete="new-password" placeholder={oauth.hasGoogleSecret ? "•••••••• unchanged" : ""} /></label>
              </>
            ) : (
              <>
                <input type="hidden" name="googleClientId" value={oauth.googleClientId} />
                <label className="field"><span>Microsoft application (client) ID</span><input name="microsoftClientId" defaultValue={oauth.microsoftClientId} autoComplete="off" /></label>
                <label className="field"><span>Microsoft client secret<small>{oauth.hasMicrosoftSecret ? "set; type a new one to replace it" : "the secret's value"}</small></span><input name="microsoftClientSecret" type="password" autoComplete="new-password" placeholder={oauth.hasMicrosoftSecret ? "•••••••• unchanged" : ""} /></label>
                <label className="field"><span>Microsoft tenant<small>a directory id or domain, or common for any account</small></span><input name="microsoftTenant" defaultValue={oauth.microsoftTenant} placeholder="common" autoComplete="off" /></label>
              </>
            )}
          </div>
        </OAuthClientSection>
      </div>
    </KeptForm>
  );
}

function isClientSet(provider: "gmail" | "microsoft365", values: MailValues): boolean {
  const oauth = values.oAuth;

  return provider === "gmail" ? oauth.googleClientId.length > 0 && oauth.hasGoogleSecret : oauth.microsoftClientId.length > 0 && oauth.hasMicrosoftSecret;
}

function GoogleGuide({ redirectUri }: { redirectUri: string }) {
  return (
    <SetupGuide redirectUri={redirectUri}>
      <li>
        In the <ExternalLink href="https://console.cloud.google.com/apis/credentials">Google Cloud console</ExternalLink> enable the Gmail API, set up the consent screen with the scope <code>gmail.readonly</code>, and create an OAuth client ID of type Web application. A Testing app&apos;s sign-in ends after 7 days: publish it (In production).
      </li>
    </SetupGuide>
  );
}

function MicrosoftGuide({ redirectUri }: { redirectUri: string }) {
  return (
    <SetupGuide redirectUri={redirectUri}>
      <li>
        In the <ExternalLink href="https://entra.microsoft.com">Entra admin center</ExternalLink> register an app with a Web redirect, add the delegated Graph permission <code>Mail.Read</code>, and create a client secret (copy its value).
      </li>
    </SetupGuide>
  );
}

// Folded until wanted, as Google Drive's: the address the app must list, what to register, and where the full guide is.
function SetupGuide({ redirectUri, children }: { redirectUri: string; children: ReactNode }) {
  return (
    <details className="hint">
      <summary>Setup guide</summary>
      <ol>
        <li>Redirect address the app must list: {redirectUri ? <code>{redirectUri}</code> : <>not known yet: set <code>Mail__PublicBaseUrl</code> on the PowerLoom service (for example <code>http://localhost:8080</code>)</>}.</li>
        {children}
        <li>Enter the ID and secret here, save, then add a mailbox below and sign in. Mailboxes are read only. Full guide: <code>docs/mail-sync.md</code>.</li>
      </ol>
    </details>
  );
}
