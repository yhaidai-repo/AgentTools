"use client";

import { useActionState } from "react";
import { ResultLine, SettingsHead, SwitchField } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { CHAT_VAULT_FIELDS } from "@/lib/chatVaultAccess";
import { saveChatVaultsAction } from "./chatVaultsActions";

interface ChatVaultsFormProps {
  /** The selected vault, whose chats the switches are for. */
  current: string;
  /** The other active vaults, one switch each. */
  others: string[];
  /** The ones switched on now. */
  allowed: string[];
}

// Configuration → Agents → Other vaults for chats (user decision 2026-12-03, moved from the Chat agent's page 2026-12-04): a
// chat uses its own vault, and a person switches on the other vaults the chats opened in the selected vault may also use.
// Agent runs keep to their own vault whatever is set here. Each switch saves as it flips.
export function ChatVaultsForm({ current, others, allowed }: ChatVaultsFormProps) {
  const [result, action] = useActionState<ActionResult | null, FormData>(saveChatVaultsAction, null);

  return (
    <form action={action} onChange={(event) => event.currentTarget.requestSubmit()} className="panel settings-card">
      <input type="hidden" name={CHAT_VAULT_FIELDS.vault} value={current} />
      <SettingsHead title="Other vaults for chats" description={`Chats opened in ${current} can also use the vaults switched on here; agent runs always stay in their own vault.`} />
      {others.length === 0 ? <p className="settings-note settings-body">Only one vault is active, so chats use that one.</p> : <VaultSwitches others={others} allowed={allowed} />}
      {result && <div className="settings-foot"><ResultLine result={result} /></div>}
    </form>
  );
}

function VaultSwitches({ others, allowed }: { others: string[]; allowed: string[] }) {
  return (
    <div className="settings-body">
      {others.map((vault) => <SwitchField key={vault} name={CHAT_VAULT_FIELDS.allowed} value={vault} label={vault} defaultChecked={allowed.includes(vault)} />)}
    </div>
  );
}
