import { open } from "node:fs/promises";
import { RunImportRefusedError } from "../models/RunImportRefusedError";

const READ_BYTES = 64 * 1024;
const MAX_CAPABILITY_LINES = 64;
const VERSIONS = ["# v2 git bundle", "# v3 git bundle"];

/** Throws unless the bundle is a plain v2 or v3 bundle: a `@filter` capability (a bundle made of a partial clone) would make the shared clone a promisor
 *  of the agent's bundle and leave objects out, so it is refused before anything is fetched. Every capability line is read, up to the first line that is
 *  not one; more than a few of them, or a header that does not end in what was read, is padding and refused. The file is the runner's own copy. */
export async function requirePlainBundle(bundleFile: string): Promise<void> {
  const [version, ...rest] = (await headOf(bundleFile)).split("\n");

  if (!VERSIONS.includes(version)) {
    throw new RunImportRefusedError("The run's bundle is not a git bundle.");
  }

  const firstOther = rest.findIndex((line) => !line.startsWith("@"));

  if (firstOther < 0 || firstOther > MAX_CAPABILITY_LINES) {
    throw new RunImportRefusedError("The run's bundle header has too many capability lines: it is not taken.");
  }

  if (rest.slice(0, firstOther).some((line) => line.startsWith("@filter"))) {
    throw new RunImportRefusedError("The run's bundle is a filtered (partial) bundle: it is not taken.");
  }
}

async function headOf(bundleFile: string): Promise<string> {
  const file = await open(bundleFile, "r");

  try {
    const buffer = Buffer.alloc(READ_BYTES);
    const { bytesRead } = await file.read(buffer, 0, READ_BYTES, 0);

    return buffer.subarray(0, bytesRead).toString("latin1");
  } finally {
    await file.close();
  }
}
