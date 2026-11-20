import { readVaultNote } from "@powerloom/vault";
import type { DocsVault } from "../models/DocsVault";
import { deleteDraftVia, trashNoteVia, writeNoteVia } from "../vaultNotes/vaultNotesApi";

// A vault's notes for the runner: read from its folder (path-guarded), and every change goes through PowerLoom's note endpoints.
export function docsVaultOf(root: string, vault: string, powerloomUrl: string): DocsVault {
  return {
    readNote: (path) => readVaultNote(root, path),
    writeNote: async (path, content) => {
      await writeNoteVia(powerloomUrl, vault, path, content);
    },
    createNote: async (path, content) => {
      await writeNoteVia(powerloomUrl, vault, path, content, true);
    },
    trashNote: async (path) => {
      await trashNoteVia(powerloomUrl, vault, path);
    },
    deleteDraft: async (path) => {
      await deleteDraftVia(powerloomUrl, vault, path);
    },
  };
}
