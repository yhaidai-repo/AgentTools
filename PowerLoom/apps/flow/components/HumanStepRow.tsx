"use client";

import { itemStatusLabel } from "@powerloom/core/src/tasks/itemStatusLabel";
import { TimeAgo } from "@powerloom/ui";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { stepTone } from "@/lib/stepLooks";
import { taskUrl } from "@/lib/webUrl";
import type { HumanBlockStep } from "@/models/HumanBlockStep";
import type { HumanItemKind } from "@/models/HumanItemKind";
import { StatusBadge } from "./StatusBadge";
import { StepTaskLink } from "./StepTaskLink";
import { StepTaskTitle } from "./StepTaskTitle";

const KINDS: Record<HumanItemKind, { mark: string; label: string }> = {
  human: { mark: "•", label: "Human task" },
  question: { mark: "?", label: "Question" },
  finding: { mark: "!", label: "Finding" },
  fact: { mark: "✓", label: "Fact to confirm" },
  handoff: { mark: "→", label: "Coordinator decides" },
};

// A person's task, question or finding between agent steps: its id and what it asks, whose it is, its status and its last
// change. The kind has its own mark and colour. A row that waits on you opens in place (its text and answer form); the id
// still links to the item's page, and an answered row links there as before. `panel` is what opens: the item as the server drew
// it, null for a row that does not wait on you.
export function HumanStepRow({ step, panel }: { step: HumanBlockStep; panel: ReactNode }) {
  const [open, setOpen] = useState(false);
  const waitsForYou = step.bucket === "you";
  const { mark, label } = KINDS[step.kind];
  const isHighlighted = waitsForYou && step.kind !== "handoff";

  return (
    <>
      <div className={`task-step human ${step.kind}${isHighlighted ? " waits" : ""}`}>
        <span className="step-mark" aria-hidden="true">{mark}</span>
        {waitsForYou ? <StepToggle open={open} onToggle={() => setOpen(!open)}>{label}</StepToggle> : <StepTaskLink taskId={step.taskId} className="step-human">{label}</StepTaskLink>}
        <span className="step-facts">
          <StepTaskTitle taskId={step.taskId} title={step.title} />
          <span className="for-who">{forWhoOf(step, waitsForYou)}</span>
        </span>
        <RowBadge step={step} waitsForYou={waitsForYou} />
        <span className="step-time">{step.updatedAt && <TimeAgo date={step.updatedAt} />}</span>
      </div>
      {waitsForYou && open && panel && <div className="step-inline">{panel}<p className="step-inline-page"><Link href={taskUrl(step.taskId)}>Open {step.taskId}</Link></p></div>}
    </>
  );
}

// A fact to confirm needs your answer but holds nothing; a hand-off the Coordinator decides needs nothing of you; an item an agent task waits for blocks the flow.
function forWhoOf(step: HumanBlockStep, waitsForYou: boolean): string {
  if (!waitsForYou) {
    return "yours";
  }

  if (step.kind === "fact") {
    return "doesn't block";
  }

  if (step.kind === "handoff") {
    return "doesn't need you";
  }

  return step.blocking ? "blocks this flow" : "for you";
}

function RowBadge({ step, waitsForYou }: { step: HumanBlockStep; waitsForYou: boolean }) {
  if (!waitsForYou) {
    return <StatusBadge tone={stepTone(step.status)} label={itemStatusLabel(step)} />;
  }

  if (step.kind === "handoff") {
    return <StatusBadge tone="open" label="with the Coordinator" />;
  }

  return step.kind === "fact" ? <StatusBadge tone="open" label="to confirm" /> : <StatusBadge tone="waits" label="waits for you" />;
}

// The row's name as a button covering the row, where a link to the item's page would be.
function StepToggle({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: string }) {
  return <button type="button" className="step-human step-link step-toggle" aria-expanded={open} onClick={onToggle}>{children}</button>;
}
