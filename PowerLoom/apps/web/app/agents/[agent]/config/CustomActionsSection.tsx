import { SwitchField } from "@/components/SwitchField";
import { ACTION_GRANT_FIELDS } from "@/lib/actionGrantForm";
import { offeredTo } from "@/lib/customActionOffer";
import type { CustomActionRow } from "@/models/CustomActionRow";
import type { CustomActionVault } from "@/models/CustomActionVault";

type ListedAction = NonNullable<CustomActionRow["listed"]>;

// The vaults' own actions (their actions/ folders), off until switched on for this agent, listed in the Access section
// (user decision 2026-12-04): one line each, what it declares folded under Details so a person can read it before granting.
export function CustomActionsSection({ vaults }: { vaults: CustomActionVault[] }) {
  return (
    <div className="custom-actions">
      <h4>Custom actions <small>off until switched on</small></h4>
      {vaults.length === 0 && <p className="hint">No vault&apos;s actions are loaded yet. A chat or run on a vault loads its <code>actions/</code> folder.</p>}
      {vaults.map((vault) => <VaultActions key={vault.vault} vault={vault} />)}
    </div>
  );
}

function VaultActions({ vault: { vault, loadedAgo, rows, errors } }: { vault: CustomActionVault }) {
  return (
    <div className="custom-vault">
      <p className="custom-vault-label">{vault} · {loadedAgo === null ? "not loaded" : `loaded ${loadedAgo} ago`}</p>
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
      {row.listed && <Details action={row.listed} />}
    </div>
  );
}

function SwitchLabel({ row }: { row: CustomActionRow }) {
  return (
    <>
      {row.name}
      {row.listed && <span className="custom-version"> {row.listed.version} · {effectLabelOf(row.listed)}</span>}
      {row.state === "changed" && <span className="custom-changed">changed since granted</span>}
    </>
  );
}

function effectLabelOf({ effect, needsPersonYes }: ListedAction): string {
  return needsPersonYes ? `${effect}, asks you first` : effect;
}

function hintOf({ listed, state }: CustomActionRow): string {
  if (!listed) {
    return "Granted, but not loaded now: it isn't offered until it loads again. Switch off to take the grant away.";
  }

  return state === "changed" ? `${listed.description} Not offered: what it declares changed. Read it under Details and switch it on to grant it again; saving it off takes the old grant away.` : listed.description;
}

function Details({ action }: { action: ListedAction }) {
  return (
    <details className="custom-details">
      <summary>Details</summary>
      <Declaration action={action} />
    </details>
  );
}

function Declaration({ action: { effect, needsPersonYes, declares } }: { action: ListedAction }) {
  return (
    <dl className="custom-declares">
      <Declared term="Reads" value={listed(declares.reads)} />
      <Declared term="Writes" value={listed(declares.writes)} />
      <Declared term="Hosts" value={listed(declares.hosts)} />
      <Declared term="Secrets" value={listed(declares.secrets)} />
      {(effect !== "read" || needsPersonYes) && <Declared term="Offered to" value={offeredTo(effect, needsPersonYes)} />}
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
