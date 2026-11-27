import { SwitchField } from "@/components/SwitchField";
import { ACTION_GRANT_FIELDS } from "@/lib/actionGrantForm";
import type { CustomActionRow } from "@/models/CustomActionRow";
import type { CustomActionVault } from "@/models/CustomActionVault";

// The vaults' own actions (their actions/ folders), off until switched on for this agent. What each declares stands
// above its switch, so a person reads it before granting.
export function CustomActionsSection({ vaults }: { vaults: CustomActionVault[] }) {
  return (
    <section className="panel config-section custom-actions">
      <h3>Custom actions <small>each vault&apos;s own; off until switched on</small></h3>
      {vaults.length === 0 && <p className="hint">No vault&apos;s actions are loaded. A chat session or a run on a vault loads the folders under its <code>actions/</code>.</p>}
      {vaults.map((vault) => <VaultActions key={vault.vault} vault={vault} />)}
    </section>
  );
}

function VaultActions({ vault: { vault, loadedAgo, rows, errors } }: { vault: CustomActionVault }) {
  return (
    <div className="custom-vault">
      <h4>{vault} <small>{loadedAgo === null ? "not loaded" : `loaded ${loadedAgo} ago`}</small></h4>
      {rows.map((row) => <CustomAction key={row.key} row={row} />)}
      {errors.map((error) => <p key={error.name} className="custom-error"><b>{error.name}</b> couldn&apos;t be built: {error.error}</p>)}
    </div>
  );
}

function CustomAction({ row }: { row: CustomActionRow }) {
  return (
    <div className="custom-action">
      <input type="hidden" name={ACTION_GRANT_FIELDS.key} value={row.key} />
      <input type="hidden" name={ACTION_GRANT_FIELDS.declaration(row.key)} value={row.declaration} />
      <SwitchField name={ACTION_GRANT_FIELDS.switch} value={row.key} label={<SwitchLabel row={row} />} hint={hintOf(row)} defaultChecked={row.state === "granted"} />
      {row.listed && <Declaration action={row.listed} />}
    </div>
  );
}

function SwitchLabel({ row }: { row: CustomActionRow }) {
  return (
    <>
      {row.name}
      {row.listed && <span className="custom-version"> {row.listed.version}</span>}
      {row.state === "changed" && <span className="custom-changed">changed since granted</span>}
    </>
  );
}

function hintOf({ listed, state }: CustomActionRow): string {
  if (!listed) {
    return "Granted, but not loaded now: it isn't offered until it loads again. Switch off to take the grant away.";
  }

  return state === "changed" ? `${listed.description} Not offered: what it declares changed. Read it below and switch it on to grant it again; saving it off takes the old grant away.` : listed.description;
}

function Declaration({ action }: { action: NonNullable<CustomActionRow["listed"]> }) {
  const { effect, needsPersonYes, declares } = action;

  return (
    <dl className="custom-declares">
      <Declared term="Effect" value={needsPersonYes ? `${effect}, needs a person's yes` : effect} />
      <Declared term="Reads" value={listed(declares.reads)} />
      <Declared term="Writes" value={listed(declares.writes)} />
      <Declared term="Hosts" value={listed(declares.hosts)} />
      <Declared term="Secrets" value={listed(declares.secrets)} />
      {(effect !== "read" || needsPersonYes) && <Declared term="Offered to" value={needsPersonYes ? "chats only, which ask you before each call; one that can't ask doesn't run it" : "chats only: agent runs get reads that need no yes"} />}
    </dl>
  );
}

function Declared({ term, value }: { term: string; value: string }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function listed(names: string[]): string {
  return names.length > 0 ? names.join(", ") : "none";
}
