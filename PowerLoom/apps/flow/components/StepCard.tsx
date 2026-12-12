"use client";

import { useLocalText } from "@powerloom/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CSSProperties, KeyboardEvent } from "react";
import { stepCardLook } from "@/lib/executionCards";
import { CARD_HEIGHT, CARD_WIDTH } from "@/lib/executionDiagram";
import type { ExecutionView, RunView, StepView } from "@/lib/views";
import { blockedReasonsOf, heldReasonsOf } from "@/lib/executionMarkers";
import type { DiagramCard } from "@/models/DiagramCard";
import { BlockedMark } from "./BlockedMark";
import { GateMarker } from "./GateMarker";
import { RunDots } from "./RunDots";

interface StepCardProps {
  card: DiagramCard;
  /** Undefined while the step has no task yet. */
  step: StepView | undefined;
  /** The step's runs, oldest first. */
  runs: readonly RunView[];
  executionStatus: ExecutionView["status"];
  label: string;
  /** The agent's colour: its slot in the config's order, as on the Flows canvas. */
  color: string;
  /** The person's task it waits for when no connection carries that marker: shown beside its dots. */
  gateBeside?: string;
  /** The steps the step's task waits for, named for the hover; empty while none. */
  waitsFor?: readonly string[];
  /** The step's result on the execution page; left out while it has none. */
  resultHref?: string;
  /** A worker of an orchestrated flow without a task: an agent the entry may call. */
  isUncalled?: boolean;
}

// One step of an execution's diagram, in the agent card look the Flows canvas shares (agent-card.css): the agent's name in
// its colour and its runs as dots, no status words (user decision 2026-11-11): the status and time are the card's tooltip.
// A held step adds a hollow dot (the reason on hover), a blocked one an amber "!" (its reasons on hover); what it waits for from a
// person is on its connections, or beside its dots when none can carry it. A click opens the step's task once it has one.
export function StepCard({ card, step, runs, executionStatus, label, color, gateBeside, waitsFor = [], resultHref, isUncalled }: StepCardProps) {
  const router = useRouter();
  const look = stepCardLook(step?.status, executionStatus, runs, step?.awaitsApproval !== undefined, isUncalled);
  const blocked = blockedReasonsOf(step);
  const title = useLocalText(cardTitle(look.line, blocked, waitsFor));
  const taskUrl = step?.taskUrl ?? null;
  const style = { left: card.x, top: card.y, width: CARD_WIDTH, height: CARD_HEIGHT, "--agent-color": color } as CSSProperties;

  const openTask = () => {
    if (taskUrl !== null) {
      router.push(taskUrl);
    }
  };

  const openTaskOnEnter = (event: KeyboardEvent) => {
    const isOnCard = event.target === event.currentTarget;

    if (isOnCard && event.key === "Enter") {
      openTask();
    }
  };

  return (
    <div className={stepCardClass(look.tone, look.dimmed, taskUrl !== null)} style={style} title={title} onClick={openTask} onKeyDown={openTaskOnEnter} role={taskUrl === null ? undefined : "link"} tabIndex={taskUrl === null ? undefined : 0}>
      <span className="agent-card-name">{label}</span>
      <span className="agent-card-dots">
        <RunDots runs={runs} />
        {blocked === null ? <HeldDot reasons={heldDotReasons(heldReasonsOf(step), waitsFor)} /> : <BlockedMark reasons={blocked} />}
        {gateBeside && <GateMarker reviewId={gateBeside} />}
        {resultHref && <Link href={resultHref} className="step-result" title="Go to this step's result" aria-label="Go to this step's result" onClick={(event) => event.stopPropagation()}><ResultIcon /></Link>}
      </span>
    </div>
  );
}

// A page with lines of text: the step's written result.
function ResultIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 1.75h5.5L13 5.25v9H4z" />
      <path d="M9.5 1.75v3.5H13M6.25 8.5h4.5M6.25 11h4.5" />
    </svg>
  );
}

function HeldDot({ reasons }: { reasons: string[] }) {
  const label = useLocalText(`Held: ${reasons.join("; ")}`);

  if (reasons.length === 0) {
    return null;
  }

  return <span className="dot held" title={label} aria-label={label} role="img" tabIndex={0} />;
}

// A step that waits for another step says which one on its held dot; the connection, not a status word, is what the card shows.
function heldDotReasons(held: string[], waitsFor: readonly string[]): string[] {
  return waitsFor.length === 0 ? held : [...held, waitsText(waitsFor)];
}

function waitsText(waitsFor: readonly string[]): string {
  return `Waits for ${waitsFor.join(", ")}`;
}

// A blocked card's tooltip says why, and a card that waits for other steps says for which.
function cardTitle(line: string, blocked: string[] | null, waitsFor: readonly string[]): string {
  const reasons = [...(blocked ?? []), ...(waitsFor.length === 0 ? [] : [waitsText(waitsFor)])];

  return reasons.length === 0 ? line : `${line}: ${reasons.join("; ")}`;
}

function stepCardClass(tone: string, dimmed: boolean, linked: boolean): string {
  return ["agent-card", "exec-step", tone, dimmed ? "dimmed" : "", linked ? "linked" : ""].filter(Boolean).join(" ");
}
