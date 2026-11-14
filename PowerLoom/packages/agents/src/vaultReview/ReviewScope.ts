import { reviewCandidates, reviewDueFacts, type DueFacts, type VaultReviewCandidates, type VaultReviewOptions } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { scanVault, type VaultIndex } from "@powerloom/vault";
import { join } from "node:path";

// The vaults one review run covers. Each is scanned once per run: the agent's actions are staged until the commit, so the
// files it reviews don't change in between.
export class ReviewScope {
  private readonly indexes = new Map<string, Promise<VaultIndex>>();
  private readonly candidateLists = new Map<string, Promise<VaultReviewCandidates>>();
  private readonly dueFactLists = new Map<string, Promise<DueFacts>>();

  constructor(
    private readonly db: PowerLoomDb,
    readonly root: string,
    readonly vaults: string[],
    readonly options: VaultReviewOptions,
    private readonly maxFacts: number,
  ) {}

  hasVault(vault: string): boolean {
    return this.vaults.includes(vault);
  }

  vaultRoot(vault: string): string {
    return join(this.root, vault);
  }

  index(vault: string): Promise<VaultIndex> {
    if (!this.indexes.has(vault)) {
      this.indexes.set(vault, scanVault(this.root, vault));
    }

    return this.indexes.get(vault)!;
  }

  candidates(vault: string): Promise<VaultReviewCandidates> {
    if (!this.candidateLists.has(vault)) {
      this.candidateLists.set(vault, this.index(vault).then((index) => reviewCandidates(this.db, index, this.options)));
    }

    return this.candidateLists.get(vault)!;
  }

  // The facts past their re-check date that this run re-checks, capped; the rest wait for the next run.
  dueFacts(vault: string): Promise<DueFacts> {
    if (!this.dueFactLists.has(vault)) {
      this.dueFactLists.set(vault, reviewDueFacts(this.db, vault, this.vaultRoot(vault), this.options, this.maxFacts));
    }

    return this.dueFactLists.get(vault)!;
  }
}
