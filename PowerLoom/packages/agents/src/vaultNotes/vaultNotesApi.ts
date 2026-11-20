import { createPowerLoomClient, problemDetail } from "@powerloom/client";

// The one way a vault note is written, trashed or deleted from the runner (single write API, stage 3): PowerLoom's endpoints check
// the path, hold the note's lock and write it, and a repeated call changes nothing. A refusal throws: a note that can't be written
// fails the run, as the file error it replaces did. The result tells whether the vault changed.
export async function writeNoteVia(powerloomUrl: string, vault: string, path: string, content: string, createOnly = false, fetcher?: typeof fetch): Promise<boolean> {
  const { data, error, response } = await createPowerLoomClient(powerloomUrl, fetcher).POST("/api/vaults/{vault}/notes/write", { params: { path: { vault } }, body: { path, content, createOnly } });

  return changedOf(data, `write ${vault}/${path}`, error, response);
}

// The note moves into the vault's .trash/ under its own path (restorable from the Vault page).
export async function trashNoteVia(powerloomUrl: string, vault: string, path: string, fetcher?: typeof fetch): Promise<boolean> {
  const { data, error, response } = await createPowerLoomClient(powerloomUrl, fetcher).POST("/api/vaults/{vault}/notes/trash", { params: { path: { vault } }, body: { path } });

  return changedOf(data, `trash ${vault}/${path}`, error, response);
}

// For good; a note that is already gone is fine.
export async function deleteDraftVia(powerloomUrl: string, vault: string, path: string, fetcher?: typeof fetch): Promise<boolean> {
  const { data, error, response } = await createPowerLoomClient(powerloomUrl, fetcher).POST("/api/vaults/{vault}/notes/delete-draft", { params: { path: { vault } }, body: { path } });

  return changedOf(data, `delete ${vault}/${path}`, error, response);
}

function changedOf(data: { changed: boolean } | undefined, what: string, error: unknown, response: Response): boolean {
  if (!data) {
    throw new Error(`PowerLoom refused to ${what}: ${problemDetail(error, response)}`);
  }

  return data.changed;
}
