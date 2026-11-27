import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { containedPath } from "@powerloom/vault";
import { MAX_ATTACHMENT_BYTES, secretFileProblem } from "./attachablePath";
import { contentTypeOf } from "./contentTypeOf";
import { containerPathOf } from "./hostPaths";
import type { AttachmentFile } from "./models/AttachmentFile";
import type { HostFolder } from "./models/HostFolder";
import type { Outcome } from "./models/Outcome";

/** A file the user names by its PC path, read through the container's mounts; secrets and oversized files are refused. */
export async function readHostFile(hostPath: string, folders: HostFolder[]): Promise<Outcome<AttachmentFile>> {
  const folder = folders.find((folder) => containerPathOf(hostPath, [folder]) !== null);
  const path = folder ? containerPathOf(hostPath, [folder]) : null;

  if (path === null) {
    return { ok: false, error: `${hostPath} is outside the folders PowerLoom can read (${folders.map((folder) => folder.hostRoot).join(", ") || "none here"}).` };
  }

  const secret = secretFileProblem(hostPath);

  if (secret) {
    return { ok: false, error: secret };
  }

  return readContained(hostPath, folder!.mount, path);
}

// A link can point elsewhere: the path it resolves to must stay in the mount and not be a secret either.
async function readContained(hostPath: string, mount: string, path: string): Promise<Outcome<AttachmentFile>> {
  const safe = await containedPath(mount, path);

  if (!safe) {
    return { ok: false, error: `${hostPath} doesn't resolve inside its allowed mount.` };
  }

  const resolvedSecret = secretFileProblem(safe);

  return resolvedSecret ? { ok: false, error: resolvedSecret } : readAttachable(hostPath, safe);
}

async function readAttachable(hostPath: string, path: string): Promise<Outcome<AttachmentFile>> {
  try {
    const { size } = await stat(path);
    const fileName = basename(path);

    if (size > MAX_ATTACHMENT_BYTES) {
      return { ok: false, error: `${hostPath} is ${Math.ceil(size / 1024 / 1024)} MB; an attachment is at most ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB.` };
    }

    return { ok: true, value: { fileName, contentType: contentTypeOf(fileName), bytes: await readFile(path) } };
  } catch (error) {
    return { ok: false, error: `${hostPath} can't be read: ${(error as Error).message}` };
  }
}
