"use client";

import { useActionState } from "react";
import { ChipListField, KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult, ChipRules, LockedChip } from "@powerloom/ui";
import type { TrustedValues } from "@/lib/mailSettings";
import { saveTrustedAddressesAction } from "./mailActions";

// A light check before saving; the server checks again and answers with its own message.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ADDRESS_RULES: ChipRules = {
  normalize: (entry) => entry.trim().toLowerCase(),
  problemOf: (entry) => (EMAIL.test(entry) ? null : `${entry} isn't an email address.`),
};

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
  const locked: LockedChip[] = trusted.reportAddress ? [{ value: trusted.reportAddress, note: ".env" }] : [];

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title="Trusted addresses" description="For the whole PowerLoom, not only this vault. PowerLoom acts on and replies to mail from these addresses and the problem-report address only." />
      <div className="settings-body">
        {/* The chips start from the saved list: the key remounts the field to show the list as the server saved it. */}
        <ChipListField key={savedList} name="addresses" label="Addresses" values={trusted.addresses} rules={ADDRESS_RULES} addLabel="Add address" placeholder="name@example.com" empty="No addresses yet, so PowerLoom acts on no one's mail." locked={locked} />
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
