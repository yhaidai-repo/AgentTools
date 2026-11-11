"use client";

import { useRouter } from "next/navigation";
import type { CSSProperties, KeyboardEvent } from "react";
import { stepCardLook } from "@/lib/executionCards";
import { CARD_HEIGHT, CARD_WIDTH } from "@/lib/executionDiagram";
import type { ExecutionView, RunView, StepView } from "@/lib/views";
import { heldReasonsOf } from "@/lib/executionMarkers";
import type { DiagramCard } from "@/models/DiagramCard";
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
  /** The gate it waits behind is drawn on a connection into it, so its dots row leaves it out. */
  gateOnLine: boolean;
}

// One step of an execution's diagram, in the agent card look the Flows canvas shares (agent-card.css): the agent's name in
// its colour and its runs as dots, no status words (user decision 2026-11-11): the status and time are the card's tooltip.
// A held step adds a hollow dot (the reason on hover); a step waiting for a person with no connection into it shows the gate
// marker beside its dots. A click opens the step's task once it has one.
export function StepCard({ card, step, runs, executionStatus, label, color, gateOnLine }: StepCardProps) {
  const router = useRouter();
  const look = stepCardLook(step?.status, executionStatus, runs, step?.awaitsApproval !== undefined);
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
    <div className={stepCardClass(look.tone, look.dimmed, taskUrl !== null)} style={style} title={look.line} onClick={openTask} onKeyDown={openTaskOnEnter} role={taskUrl === null ? undefined : "link"} tabIndex={taskUrl === null ? undefined : 0}>
      <span className="agent-card-name">{label}</span>
      <span className="agent-card-dots">
        <RunDots runs={runs} />
        <HeldDot reasons={heldReasonsOf(step)} />
        {step?.awaitsApproval && !gateOnLine && <GateMarker reviewId={step.awaitsApproval} />}
      </span>
    </div>
  );
}

function HeldDot({ reasons }: { reasons: string[] }) {
  if (reasons.length === 0) {
    return null;
  }

  const label = `Held: ${reasons.join("; ")}`;

  return <span className="dot held" title={label} aria-label={label} role="img" tabIndex={0} />;
}

function stepCardClass(tone: string, dimmed: boolean, linked: boolean): string {
  return ["agent-card", "exec-step", tone, dimmed ? "dimmed" : "", linked ? "linked" : ""].filter(Boolean).join(" ");
}
