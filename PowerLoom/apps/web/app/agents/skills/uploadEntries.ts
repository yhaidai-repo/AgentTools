import type { SkillUploadEntry } from "./models/SkillUploadEntry";

// The API's limits (SkillPackages); a larger upload wouldn't even pass the server action's body limit.
const MAX_FILES = 300;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

// Files from a picker; a chosen folder's files know their path inside it.
export function pickedEntries(files: FileList | null): SkillUploadEntry[] {
  return [...(files ?? [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }));
}

// Files and folders dropped on the page. The entries are taken before the first await: the browser empties the
// transfer once the drop event is over.
export async function droppedEntries(transfer: DataTransfer): Promise<SkillUploadEntry[]> {
  const dropped = [...transfer.items].map((item) => item.webkitGetAsEntry()).filter((entry) => entry !== null);

  return filesUnderAll(dropped);
}

// Why these can't be uploaded, or null.
export function uploadProblem(entries: SkillUploadEntry[]): string | null {
  if (entries.length === 0) {
    return "Choose a .zip, a skill's folder or its files.";
  }

  if (entries.length > MAX_FILES) {
    return `${entries.length} files; at most ${MAX_FILES}.`;
  }

  const bytes = entries.reduce((sum, entry) => sum + entry.file.size, 0);

  return bytes > MAX_TOTAL_BYTES ? "The upload is over 20 MB." : null;
}

async function filesUnderAll(entries: FileSystemEntry[]): Promise<SkillUploadEntry[]> {
  const found = await Promise.all(entries.map(filesUnder));

  return found.flat();
}

async function filesUnder(entry: FileSystemEntry): Promise<SkillUploadEntry[]> {
  if (entry.isFile) {
    return [await droppedFile(entry as FileSystemFileEntry)];
  }

  return filesUnderAll(await folderEntries((entry as FileSystemDirectoryEntry).createReader()));
}

function droppedFile(entry: FileSystemFileEntry): Promise<SkillUploadEntry> {
  return new Promise((resolve, reject) => entry.file((file) => resolve({ file, path: entry.fullPath.replace(/^\//, "") }), reject));
}

// A reader hands out a folder's entries in batches, then an empty one.
async function folderEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  const found: FileSystemEntry[] = [];
  let batch: FileSystemEntry[];

  do {
    batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    found.push(...batch);
  } while (batch.length > 0);

  return found;
}
