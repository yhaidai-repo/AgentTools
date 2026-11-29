"use client";

import { ChipListField, SettingsHead } from "@powerloom/ui";
import type { ChipRules, LockedChip } from "@powerloom/ui";
import type { TrustedValues } from "@/lib/mailSettings";

// A light check before saving; the server checks again and answers with its own message.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ADDRESS_RULES: ChipRules = {
  normalize: (entry) => entry.trim().toLowerCase(),
  problemOf: (entry) => (EMAIL.test(entry) ? null : `${entry} isn't an email address.`),
};

// One list for the whole PowerLoom decides whose mail it acts on and replies to; it sits in the Mail sync card and saves with
// it (user decision 2026-11-29). The report address comes from .env, is always trusted and is only shown. `trusted` is null
// while PowerLoom isn't reachable: then no field, so an empty box can't overwrite the real list.
export function TrustedAddressesSection({ trusted }: { trusted: TrustedValues | null }) {
  return (
    <div className="card-section">
      <SettingsHead title="Trusted addresses" description="For the whole PowerLoom, not only this vault. PowerLoom acts on and replies to mail from these addresses and the problem-report address only." />
      <div className="settings-body">
        {trusted ? <TrustedAddressesField trusted={trusted} /> : <p className="text-warn">Trusted addresses: unknown, PowerLoom isn&apos;t reachable.</p>}
      </div>
    </div>
  );
}

function TrustedAddressesField({ trusted }: { trusted: TrustedValues }) {
  const savedList = trusted.addresses.join("\n");
  const locked: LockedChip[] = trusted.reportAddress ? [{ value: trusted.reportAddress, note: ".env" }] : [];

  // The chips start from the saved list: the key remounts the field to show the list as the server saved it.
  return <ChipListField key={savedList} name="addresses" label="Addresses" values={trusted.addresses} rules={ADDRESS_RULES} addLabel="Add address" placeholder="name@example.com" empty="No addresses yet, so PowerLoom acts on no one's mail." locked={locked} />;
}
