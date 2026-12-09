import type { PowerLoomDb } from "@powerloom/db";
import type { Action } from "../models/Action";
import type { OwnedRecord } from "../models/OwnedRecord";
import type { Outcome } from "../models/Outcome";
import type { VaultAccess } from "../models/VaultAccess";
import { executionRef, pbiRef } from "../pbiContext/refNames";
import { refInVaults } from "../pbiContext/refOwnership";
import { ACTION_TARGETS } from "./actionTargets";

type Input = Record<string, unknown>;

const WHERE_TO_ALLOW = "A person allows more vaults in Configuration → Agents → Other vaults for chats.";

// What every vault shares stays out of the check (user decision 2026-12-03): agents, skills, PowerLoom's status, logs,
// telemetry and dead letters belong to no vault. Listed by exact name, so a new action is never global by its prefix.
// agent.run is not global: it names a task of a vault.
const GLOBAL_ACTIONS = new Set([
  "agent.clearLimit",
  "agent.create",
  "agent.delete",
  "agent.framework",
  "agent.get",
  "agent.global",
  "agent.list",
  "agent.pause",
  "agent.saveFramework",
  "agent.saveGlobal",
  "agent.update",
  "skill.create",
  "skill.folders.save",
  "skill.get",
  "skill.list",
  "skill.remove",
  "skill.restore",
  "skill.save",
  "deadletter.discard",
  "deadletter.discardAll",
  "deadletter.list",
  "deadletter.replay",
  "status.get",
  "logs.read",
  "performance.read",
  "telemetry.logs",
  "traces.list",
  "trace.get",
]);

/** Whether a chat's call of the action is held to its vaults: it takes a vault, or addresses a vault's records by id. */
export function isVaultScoped(action: Action<unknown, unknown>): boolean {
  if (isGlobal(action.name)) {
    return false;
  }

  return takesVault(action) || ACTION_TARGETS[action.name] !== undefined;
}

/** Whether the action's input has a vault, which a chat may leave out. */
export function takesVault(action: Action<unknown, unknown>): boolean {
  const shape = (action.input as { shape?: Record<string, unknown> }).shape ?? {};

  return "vault" in shape;
}

/**
 * A chat's call held to its vaults (user decision 2026-12-03): the input with the session's vault where the call names
 * none, or why it may not run because the vault it names, or a record it addresses, is in no vault the chat may use.
 */
export async function checkVaultAccess(db: PowerLoomDb, action: Action<unknown, unknown>, input: Input, access: VaultAccess): Promise<Outcome<Input>> {
  const named = withSessionVault(action, input, access.session);
  const refused = await firstRefused(db, recordsOf(action, named), access.allowed);

  return refused === undefined ? { ok: true, value: named } : { ok: false, error: refusalOf(refused, access.allowed) };
}

/** Whether the action is one every vault shares, listed by its exact name. */
export function isGlobal(name: string): boolean {
  return GLOBAL_ACTIONS.has(name);
}

// A record that decides the vault (a child PBI's parent) leaves it to the action.
function withSessionVault(action: Action<unknown, unknown>, input: Input, session: string): Input {
  const vaultFrom = ACTION_TARGETS[action.name]?.vaultFrom;
  const isDecidedByRecord = vaultFrom !== undefined && input[vaultFrom] !== undefined && input[vaultFrom] !== null;

  if (!takesVault(action) || isPresent(input.vault) || isDecidedByRecord) {
    return input;
  }

  return { ...input, vault: session };
}

function recordsOf(action: Action<unknown, unknown>, input: Input): OwnedRecord[] {
  const vault: OwnedRecord[] = takesVault(action) && isPresent(input.vault) ? [{ family: "VAULT", id: String(input.vault) }] : [];

  return [...vault, ...(ACTION_TARGETS[action.name]?.records(input) ?? [])];
}

async function firstRefused(db: PowerLoomDb, records: OwnedRecord[], allowed: readonly string[]): Promise<OwnedRecord | undefined> {
  const owned = await Promise.all(records.map((record) => refInVaults(db, record, allowed)));

  return records.find((_record, index) => !owned[index]);
}

function refusalOf(record: OwnedRecord, allowed: readonly string[]): string {
  const vaults = allowed.join(", ");

  if (record.family === "VAULT") {
    return `This chat can't use vault ${record.id}: it may use ${vaults}. ${WHERE_TO_ALLOW}`;
  }

  return `${labelOf(record)} isn't in a vault this chat may use (${vaults}). ${WHERE_TO_ALLOW}`;
}

function labelOf({ family, id }: OwnedRecord): string {
  const labels: Partial<Record<OwnedRecord["family"], string>> = { PBI: pbiRef(Number(id)), FX: executionRef(id), SCHEDULE: `Schedule ${id}`, PR: `Pull request ${id}`, COMMENT: `Review comment ${id}` };

  return labels[family] ?? id;
}

function isPresent(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}
