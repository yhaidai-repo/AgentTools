import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { isCaseName, isOwnerName, isPngName } from "../cases/names";
import type { Outcome } from "../models/Outcome";

const MAX_BYTES = 2 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// A screenshot the agent saved in its case folder, for the Demonstration guide: names only, never a path, a regular PNG
// of 2 MB at most.
export async function readImage(root: string, owner: string, caseName: string, file: string): Promise<Outcome<{ base64: string }>> {
  if (!isOwnerName(owner) || !isCaseName(caseName) || !isPngName(file)) {
    return { ok: false, status: 400, reason: "Use owner/case and a PNG filename; paths are not accepted." };
  }

  const path = join(root, owner, caseName, file);
  const info = await lstat(path).catch(() => null);

  if (!info) {
    return { ok: false, status: 404, reason: "Screenshot not found; save it with a simple filename in the case output directory." };
  }

  if (!info.isFile() || info.size > MAX_BYTES) {
    return { ok: false, status: 400, reason: "Use a regular PNG no larger than 2 MB." };
  }

  return pngOf(await readFile(path));
}

function pngOf(content: Buffer): Outcome<{ base64: string }> {
  if (content.length < 24 || !content.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return { ok: false, status: 400, reason: "Not a PNG screenshot." };
  }

  return { ok: true, value: { base64: content.toString("base64") } };
}
