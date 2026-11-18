import { posix } from "node:path";
import { z } from "zod";
import type { RepoArea } from "./models/RepoArea";
import { repoCommandInput } from "./repoCommands";

const AREA_NAME = /^[\w][\w .-]*$/;
const RESTORE_MAX_CHARS = 300;

/** Why a restore target is no path inside the repo, or null when it is one (or empty, which clears it). */
export function pathProblem(path: string): string | null {
  const text = path.trim();

  if (text.length === 0) {
    return null;
  }

  const normalized = posix.normalize(text.replaceAll("\\", "/"));

  return posix.isAbsolute(normalized) || normalized.startsWith("..") ? `"${path}" must be a path inside the repo, relative to its root` : null;
}

/** A restore target as input: a path inside the repo (a solution, a project or a folder); empty clears it. */
export const restoreTargetInput = z.string().trim().max(RESTORE_MAX_CHARS).superRefine((value, context) => {
  const problem = pathProblem(value);

  if (problem) {
    context.addIssue({ code: "custom", message: problem });
  }
});

/** One area as input; an empty part is not set. */
export const repoAreaInput = z.object({
  name: z.string().trim().min(1).max(60).regex(AREA_NAME, "an area name is words, spaces, dots and dashes"),
  folder: restoreTargetInput.refine((folder) => folder.length > 0, "an area needs its folder, relative to the repo's root"),
  restore: restoreTargetInput.default(""),
  build: repoCommandInput.default(""),
  test: repoCommandInput.default(""),
});

export type RepoAreaInput = z.infer<typeof repoAreaInput>;

/** The stored area for an input: the folder with forward slashes and no trailing one, an empty part as null. */
export function areaOf(input: RepoAreaInput): RepoArea {
  const folder = posix.normalize(input.folder.replaceAll("\\", "/")).replace(/\/$/, "");

  return { name: input.name, folder, restore: input.restore || null, build: input.build || null, test: input.test || null };
}
