import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PowerLoomDb } from "@powerloom/db";

/** A vaults root with these vaults' folders as VAULTS_DIR, a database that knows them, and the way back. */
export async function vaultsFolder(...vaults: string[]) {
  const root = await mkdtemp(join(tmpdir(), "user-actions-test-"));
  const prior = process.env.VAULTS_DIR;

  await Promise.all(vaults.map((vault) => mkdir(join(root, vault))));
  process.env.VAULTS_DIR = root;

  return {
    root,
    db: {
      select: () => ({ from: () => ({ where: async () => [{ name: vaults[0], removedAt: null }] }) }),
      insert: () => ({ values: () => ({ onConflictDoUpdate: async () => {} }) }),
    } as unknown as PowerLoomDb,
    remove: async () => {
      restoreVaultsDir(prior);
      await rm(root, { recursive: true, force: true });
    },
  };
}

function restoreVaultsDir(prior: string | undefined): void {
  if (prior === undefined) {
    delete process.env.VAULTS_DIR;
  } else {
    process.env.VAULTS_DIR = prior;
  }
}
