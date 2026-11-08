"use client";

import Link from "next/link";
import type { MouseEvent } from "react";
import { outcomeDot } from "@powerloom/ui";
import { runDotsOf, runDotTitle } from "@/lib/executionCards";
import type { RunView } from "@/lib/views";

// A step card's runs, one dot each coloured by its outcome, the latest few with "+N" for the earlier ones, which opens the
// step's task. A dot opens its run's page; neither takes the card's own click.
export function RunDots({ runs }: { runs: readonly RunView[] }) {
  const dots = runDotsOf(runs);

  if (dots.shown.length === 0) {
    return null;
  }

  return (
    <span className="agent-card-dots">
      {dots.hidden > 0 && <Link href={dots.shown[0].taskUrl} className="run-dots-more" onClick={keepFromCard}>+{dots.hidden}</Link>}
      {dots.shown.map((run) => <Link key={run.runId} href={run.runUrl} className={`dot ${outcomeDot(run.outcome)}`} title={runDotTitle(run)} aria-label={runDotTitle(run)} onClick={keepFromCard} />)}
    </span>
  );
}

function keepFromCard(event: MouseEvent) {
  event.stopPropagation();
}
