import type { Outcome } from "@powerloom/action-sdk/protocol";
import { MANIFEST_FILE } from "./constants";
import { declarationProblem } from "./declarationProblem";
import type { ActionFile } from "./models/ActionFile";
import type { ActionLookup } from "./models/ActionLookup";
import type { ActionManifest } from "./models/ActionManifest";
import { parseManifest } from "./parseManifest";

export function checkedManifest(files: ActionFile[], folderName: string, lookup: ActionLookup): Outcome<ActionManifest> {
  const file = files.find((candidate) => candidate.path === MANIFEST_FILE);

  if (file === undefined) {
    return { ok: false, error: `The folder has no ${MANIFEST_FILE}.` };
  }

  const manifest = parseManifest(file.content.toString("utf8"));

  if (!manifest.ok) {
    return manifest;
  }

  const problem = declarationProblem(manifest.value, folderName, files, lookup);

  return problem === null ? manifest : { ok: false, error: problem };
}
