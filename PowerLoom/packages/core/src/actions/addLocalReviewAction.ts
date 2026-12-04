import { z } from "zod";
import type { AddedLocalReview } from "../models/AddedLocalReview";
import type { Action } from "../models/Action";
import type { NewLocalReview } from "../models/NewLocalReview";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

// Reviews → Add local review (user decision 2026-10-25): a branch of a repo with a checkout on this PC against a base, without Azure DevOps; an Azure DevOps repo qualifies when its checkout is in the repos folder (KI-043).
export const addLocalReviewAction: Action<NewLocalReview, AddedLocalReview> = {
  name: "review.addLocal",
  description: "Add a review of a branch of a repo that has a checkout on this PC (a folder of the repos root named like the repo: a local repo added in Settings → Repositories, or an Azure DevOps repo checked out there; no push and no Azure DevOps needed): the branch is compared with the base branch, like a pull request. Each review run reviews the branch's head at its start, so a rerun picks up new commits. The review waits until review_queue starts it. Ask the user for the repo (offer the vault's enabled repos with a checkout on this PC, settings_get) and the branch; the base and the PBI only if they want them.",
  input: z.object({
    vault: vaultInput,
    repo: z.string().trim().min(1).describe("An enabled repo of the vault with a checkout in the repos folder (local or Azure DevOps): its name, which is also its folder name"),
    branch: z.string().trim().min(1).describe("The branch, e.g. feature/30474-other-payer"),
    baseBranch: z.string().trim().min(1).nullable().default(null).describe("What the branch is compared with; null: the repo's default branch"),
    pbi: z.string().trim().min(1).nullable().default(null).describe("The review's PBI; null: the number in the branch name"),
  }),
  async run(context, input) {
    return mapOutcome(await context.powerloom.addLocalReview(input), (added) => added);
  },
};
