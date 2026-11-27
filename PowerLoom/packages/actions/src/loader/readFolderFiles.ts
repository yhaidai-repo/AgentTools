import type { Outcome } from "@powerloom/action-sdk/protocol";
import { FolderWalk } from "./FolderWalk";
import { listedContent } from "./listedContent";
import type { ActionFile } from "./models/ActionFile";

// Every file of the folder, read once: what is hashed, checked and built is this snapshot, whatever changes on disk.
export async function readFolderFiles(folder: string): Promise<Outcome<ActionFile[]>> {
  const listed = await new FolderWalk(folder).files();

  if (!listed.ok) {
    return listed;
  }

  const files = listed.value.map(async (file) => ({ path: file.path, content: await listedContent(folder, file) }));

  return { ok: true, value: await Promise.all(files) };
}
