import { config, type PowerLoomDb } from "@powerloom/db";
import { like } from "drizzle-orm";
import type { OfferedTool } from "../models/OfferedTool";
import type { ToolOffer } from "../models/ToolOffer";
import { readValue, saveValue } from "../settings";

// What each agent's latest run, and the latest chat session, was given, one config row per vault and holder: the
// Tools tab lists every tool there is, used or not (user request 2026-10-25), from what the runs really got.
const OFFER_KEY = "toolsOffered";
// Every tool the vault's runs and sessions were ever given, as last offered: a tool only some runs get (the web document
// tools, when the PBI has unread pages) keeps its description after a later run without it.
const KNOWN_KEY = "toolsKnown";

export async function saveToolOffer(db: PowerLoomDb, vault: string, holder: string, tools: OfferedTool[]): Promise<void> {
  const offer: ToolOffer = { holder, offeredAt: new Date().toISOString(), tools };

  await saveValue(db, offerKey(vault, holder), offer);
  await rememberTools(db, vault, tools);
}

/** Every tool a run or a session of the vault was given, as it was last offered. */
export async function readKnownTools(db: PowerLoomDb, vault: string): Promise<OfferedTool[]> {
  return (await readValue<OfferedTool[]>(db, knownKey(vault))) ?? [];
}

export async function readToolOffers(db: PowerLoomDb, vault: string): Promise<ToolOffer[]> {
  const prefix = offerKey(vault, "");
  const rows = await db.select({ key: config.key, value: config.value }).from(config).where(like(config.key, `${prefix}%`));

  return rows.filter((row) => row.key.startsWith(prefix)).map((row) => row.value as ToolOffer);
}

// A read, then a write: two runs saving at once may lose one's refresh, which that agent's next run repeats.
async function rememberTools(db: PowerLoomDb, vault: string, tools: OfferedTool[]): Promise<void> {
  await saveValue(db, knownKey(vault), knownAfter(await readKnownTools(db, vault), tools));
}

/** The known tools after an offer: the offered ones as now offered, the others as before. */
export function knownAfter(known: OfferedTool[], offered: OfferedTool[]): OfferedTool[] {
  const names = new Set(offered.map((tool) => tool.name));

  return [...known.filter((tool) => !names.has(tool.name)), ...offered];
}

function knownKey(vault: string): string {
  return `${KNOWN_KEY}:${vault}`;
}

function offerKey(vault: string, holder: string): string {
  return `${OFFER_KEY}:${vault}:${holder}`;
}
