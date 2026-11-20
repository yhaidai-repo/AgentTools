import type { DevHubClient } from "@powerloom/devhub";
import { readFile } from "node:fs/promises";
import type { AgentDeps } from "../models/AgentDeps";
import type { DevHubAccess } from "../models/DevHubAccess";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import type { SourcesImport } from "./models/SourcesImport";
import type { UnpushedBranch } from "./models/UnpushedBranch";

/** Sends each branch's commits to DevHub as a bundle (made in a temp file that is removed after the send) and answers the sources the stack's start names. The first refusal ends it. */
export async function importSources(deps: AgentDeps, access: DevHubAccess, branches: UnpushedBranch[]): Promise<SourcesImport> {
  const sources = [];

  for (const unpushed of branches) {
    const sent = await importOne(deps, access.client, unpushed);

    if (!sent.ok) {
      return sent;
    }

    sources.push({ repo: unpushed.repo.catalogName ?? unpushed.repo.name, sha: unpushed.sha });
  }

  return { ok: true, sources };
}

// The repo is held while its bundle is made, so a refresh cannot rewrite the clone under it.
async function importOne(deps: AgentDeps, client: DevHubClient, unpushed: UnpushedBranch): Promise<{ ok: true } | { ok: false; result: OutsideToolResult }> {
  try {
    await deps.repoCache.acquire([unpushed.repo]);

    return await sendBundle(deps, client, unpushed);
  } catch (error) {
    return { ok: false, result: { text: `${unpushed.branch} of ${unpushed.repo.name} could not be bundled for DevHub: ${(error as Error).message} Nothing was started.`, isError: true } };
  } finally {
    deps.repoCache.release([unpushed.repo]);
  }
}

async function sendBundle(deps: AgentDeps, client: DevHubClient, unpushed: UnpushedBranch): Promise<{ ok: true } | { ok: false; result: OutsideToolResult }> {
  const bundle = await deps.repoCache.bundleBranch(unpushed.repo, unpushed.base, unpushed.sha);

  try {
    const answer = await client.importSource({ repo: unpushed.repo.catalogName ?? unpushed.repo.name, base: bundle.base, sha: bundle.sha }, new Uint8Array(await readFile(bundle.file)));

    return answer.ok ? { ok: true } : { ok: false, result: { text: `DevHub did not take ${unpushed.branch} of ${unpushed.repo.name}: ${answer.message} Nothing was started.`, isError: true, denied: answer.denied } };
  } finally {
    await bundle.dispose();
  }
}
