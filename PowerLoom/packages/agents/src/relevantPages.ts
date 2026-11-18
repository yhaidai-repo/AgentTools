import { confluencePageProblem, pageTitleFromUrl } from "@powerloom/core";
import type { PbiConfluencePage } from "@powerloom/db";
import { z } from "zod";
import { commitRunOutputs } from "./outputs/commitRunOutputs";
import type { RunOutput } from "./outputs/models/RunOutput";
import type { RelevantPage } from "./models/RelevantPage";

// The output field refinement and research share (user decision 2026-10-02): useful Confluence pages, like relevant docs.
export const relevantPagesInput = z
  .array(z.object({ url: z.string(), why: z.string() }))
  .default([])
  .describe("Confluence pages (their links) the later agents should read, and why; none is fine");

export function relevantPageProblems(pages: RelevantPage[]): string[] {
  return pages.map((page) => confluencePageProblem(page.url)).filter((problem): problem is string => problem !== null);
}

// The output that adds the pages to the PBI's page list when the run succeeds; pages already listed keep their entry.
export function pagesOutput(adoId: number, pages: RelevantPage[], by: PbiConfluencePage["by"]): RunOutput {
  return { kind: "pbi-pages", payload: { adoId, pages: pages.map((page) => ({ url: page.url, title: pageTitleFromUrl(page.url), why: page.why, by })) } };
}

/** Adds the pages to the PBI's list now (a step of no run, nothing to do for no page). */
export async function commitRelevantPages(powerloomUrl: string, adoId: number, pages: RelevantPage[], by: PbiConfluencePage["by"], fetcher?: typeof fetch): Promise<void> {
  if (pages.length === 0) {
    return;
  }

  await commitRunOutputs(powerloomUrl, 0, null, [pagesOutput(adoId, pages, by)], fetcher);
}

// The pages an agent read in its run join the ones it listed (user decision 2026-10-02: refinement keeps what it used);
// a listed page keeps the agent's reason.
export function withPagesRead(listed: RelevantPage[], readUrls: string[], why: string): RelevantPage[] {
  const unlisted = readUrls.filter((url) => !listed.some((page) => page.url === url));

  return [...listed, ...unlisted.map((url) => ({ url, why }))];
}
