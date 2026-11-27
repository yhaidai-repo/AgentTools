"use client";

import { useTransition } from "react";
import type { GoogleDriveValues } from "@/models/GoogleDriveValues";
import { signOutGoogleDriveAction } from "./googleDriveActions";

// Who is signed in; signing in goes through Google's own page. `message` says how the last sign-in went.
export function GoogleSignInLine({ values, message }: { values: GoogleDriveValues; message: string | null }) {
  const [isPending, startTransition] = useTransition();
  const hasClient = values.clientId.length > 0 && values.hasClientSecret;

  return (
    <div className="settings-body">
      {message && <p className="hint">{message}</p>}
      <div className="who-line">
        {values.account ? <span>Signed in as <b>{values.account}</b></span> : <span className="muted">Nobody signed in.</span>}
        {hasClient && <a className="button secondary" href="/settings/google-drive/start">{values.account ? "Sign in again" : "Sign in with Google"}</a>}
        {values.account && <button type="button" className="link-button" disabled={isPending} onClick={() => startTransition(async () => void (await signOutGoogleDriveAction()))}>Sign out</button>}
      </div>
    </div>
  );
}
