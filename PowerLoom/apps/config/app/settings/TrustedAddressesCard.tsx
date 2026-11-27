"use client";

import { useActionState } from "react";
import { KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { TrustedValues } from "@/lib/mailSettings";
import { saveTrustedAddressesAction } from "./mailActions";

// One list for the whole PowerLoom decides whose mail it acts on and replies to. The report address comes from .env, is always trusted and is only
// shown. `trusted` is null while PowerLoom isn't reachable: then no form, so an empty box can't overwrite the real list.
export function TrustedAddressesCard({ trusted }: { trusted: TrustedValues | null }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveTrustedAddressesAction, null);

  if (!trusted) {
    return (
      <section className="panel settings-card">
        <SettingsHead title="Trusted addresses" />
        <div className="settings-body"><p className="text-warn">Trusted addresses: unknown, PowerLoom isn&apos;t reachable.</p></div>
      </section>
    );
  }

  const savedList = trusted.addresses.join("\n");

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title="Trusted addresses" description="For the whole PowerLoom, not only this vault. PowerLoom acts on and replies to mail from these addresses and the problem-report address only." />
      <div className="settings-body">
        <label className="field">
          <span>Addresses<small>one per line</small></span>
          {/* A typed-in textarea ignores a new default: the key remounts it to show the list as the server saved it. */}
          <textarea key={savedList} name="addresses" rows={6} spellCheck={false} defaultValue={savedList} placeholder="name@example.com" />
        </label>
        <p className="hint">{trusted.reportAddress ? <>Problem reports go to <code>{trusted.reportAddress}</code> (set in .env).</> : "No report address set."}</p>
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
