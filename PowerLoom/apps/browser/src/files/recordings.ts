import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { filesUnder } from "../cases/caseFiles";
import { isOwnerName } from "../cases/names";
import type { DeletedArtifacts } from "../models/DeletedArtifacts";
import type { Outcome } from "../models/Outcome";
import type { OwnerArtifacts } from "../models/OwnerArtifacts";

// Every owner with a recordings folder, for PowerLoom's cleanup to judge by its runs.
export async function listOwners(root: string): Promise<OwnerArtifacts[]> {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  const owners = entries.filter((entry) => entry.isDirectory()).map((entry) => ownerOf(root, entry.name));

  return (await Promise.all(owners)).sort((a, b) => a.owner.localeCompare(b.owner));
}

// Removes an owner's recordings folder (a dry run only measures it); the caller refuses while the owner's case is open.
export async function deleteOwner(root: string, owner: string, dryRun: boolean): Promise<Outcome<DeletedArtifacts>> {
  if (!isOwnerName(owner)) {
    return { ok: false, status: 400, reason: "Pass an owner (letters, digits, - and _)." };
  }

  const folder = join(root, owner);
  const files = await filesUnder(folder);

  if (files.length === 0) {
    return { ok: false, status: 404, reason: `${owner} has no recordings.` };
  }

  const bytes = await sizeOf(files);

  if (!dryRun) {
    await rm(folder, { recursive: true, force: true });
  }

  return { ok: true, value: { owner, files: files.length, bytes, dryRun } };
}

async function ownerOf(root: string, owner: string): Promise<OwnerArtifacts> {
  const files = await Promise.all((await filesUnder(join(root, owner))).map((file) => stat(file)));
  const folder = await stat(join(root, owner));
  const newest = Math.max(folder.mtimeMs, ...files.map((file) => file.mtimeMs));

  return { owner, bytes: files.reduce((sum, file) => sum + file.size, 0), modifiedAt: new Date(newest).toISOString() };
}

async function sizeOf(files: string[]): Promise<number> {
  const sizes = await Promise.all(files.map(async (file) => (await stat(file)).size));

  return sizes.reduce((sum, size) => sum + size, 0);
}
