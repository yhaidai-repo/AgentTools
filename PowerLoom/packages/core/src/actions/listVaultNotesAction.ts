import type { PowerLoomDb } from "@powerloom/db";
import { isProtectedNote } from "@powerloom/vault";
import { z } from "zod";
import type { Action } from "../models/Action";
import type { PowerLoomNote } from "../models/PowerLoomNote";
import type { VaultNote } from "../models/VaultNote";
import type { VaultNoteEntry } from "../models/VaultNoteEntry";
import { periodStart } from "../periods";
import { listVaultNotes, notesWrittenByPowerLoom } from "../vaultPage/vaultNotes";
import { withWriteActions } from "../vaultPage/vaultNoteWrites";
import { mountedVaultRoot } from "../vaultPage/vaultRoot";
import { limitInput, periodInput, vaultInput } from "./inputs";

const MAX_RUN_NOTES = 500;
const DEFAULT_RUN_NOTES = 200;

type ListVaultNotesInput = {
  vault?: string | undefined;
  period?: string | undefined;
  writtenByPowerLoom?: boolean | undefined;
  folder?: string | undefined;
  search?: string | undefined;
  offset?: number | undefined;
  limit: number;
};

type VaultNotesAnswer = VaultNoteEntry[] | { text: string };

const folderInput = z.string().trim().optional().describe("Only the notes under this folder, relative to the vault root (e.g. shop/orders/); left out, every note");
const searchInput = z.string().trim().min(1).optional().describe("A substring of the note's path or title");

// The Vault page's notes: every note of the docs vault, or (writtenByPowerLoom) the ones the tech-writer changed in the
// period, newest change first, with what the run did to each. A run's agent reads them as lines (path, title, protected
// notes marked) to find the note a link or a decision names; the vault review never removes a protected one.
export const listVaultNotesAction: Action<ListVaultNotesInput, VaultNotesAnswer> = {
  name: "vault.notes",
  effect: "read",
  description: "List a docs vault's notes (path, title, authors), or with writtenByPowerLoom only the notes PowerLoom's tech-writer wrote in the period, with the run (pass RUN-<runId> to run_get) and whether it created or updated the note. folder keeps the notes under one folder; search matches a substring of the path or title.",
  input: z.object({
    vault: vaultInput,
    period: periodInput,
    writtenByPowerLoom: z.boolean().default(false).describe("Only the notes PowerLoom wrote in the period, with their action and run"),
    folder: folderInput,
    search: searchInput,
    limit: limitInput(500, 100),
  }),
  inRun: {
    description: "List the task's vault's notes, one line each (path and title; protected notes are marked and never removed), e.g. to find the right target for a link. folder keeps the notes under one folder; search matches a substring of the path or title.",
    input: z.object({
      folder: folderInput,
      search: searchInput,
      offset: z.number().int().min(0).default(0).describe("Skip this many notes"),
      limit: limitInput(MAX_RUN_NOTES, DEFAULT_RUN_NOTES),
    }),
  },
  async run(context, input) {
    const root = await mountedVaultRoot((input.vault ?? context.sessionVault)!, context.db);

    if (!root.ok) {
      return root;
    }

    const notes = await listVaultNotes(root.value);
    const entries = input.writtenByPowerLoom ? await writtenEntries(context.db, input, notes) : notes;
    const matching = entries.filter((entry) => isUnder(entry, input.folder) && matchesSearch(entry, input.search));
    const offset = input.offset ?? 0;
    const page = matching.slice(offset, offset + input.limit);

    return { ok: true, value: context.callingRun ? { text: noteLines(page, matching.length - offset - page.length, offset + page.length) } : page };
  },
};

async function writtenEntries(db: PowerLoomDb, input: ListVaultNotesInput, notes: VaultNote[]): Promise<VaultNoteEntry[]> {
  const since = await periodStart(db, input.period ?? "30d", input.vault!);
  const written = await withWriteActions(db, input.vault!, notesWrittenByPowerLoom(notes, since));
  const authorsByPath = new Map(notes.map((note) => [note.path, note.authors]));

  return written.map((note) => withAuthors(note, authorsByPath.get(note.path) ?? []));
}

function withAuthors(note: PowerLoomNote, authors: string[]): VaultNoteEntry {
  return { path: note.path, title: note.title, authors, runId: note.runId, action: note.action, createdByRunId: note.createdByRunId };
}

function isUnder(entry: VaultNoteEntry, folder: string | undefined): boolean {
  return !folder || entry.path.startsWith(folder);
}

function matchesSearch(entry: VaultNoteEntry, search: string | undefined): boolean {
  if (!search) {
    return true;
  }

  const needle = search.toLowerCase();

  return entry.path.toLowerCase().includes(needle) || entry.title.toLowerCase().includes(needle);
}

function noteLines(notes: VaultNoteEntry[], rest: number, nextOffset: number): string {
  if (notes.length === 0) {
    return "No notes there.";
  }

  const lines = notes.map((note) => `${note.path} · "${note.title}"${isProtectedNote(note.path) ? " · protected" : ""}`);

  return lines.join("\n") + (rest > 0 ? `\n… ${rest} more; call again with offset ${nextOffset}.` : "");
}
