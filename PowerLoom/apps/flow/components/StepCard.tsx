"use client";

import { useRouter } from "next/navigation";
import type { CSSProperties, KeyboardEvent } from "react";
import { stepCardLook } from "@/lib/executionCards";
import { CARD_HEIGHT, CARD_WIDTH } from "@/lib/executionDiagram";
import type { ExecutionView, RunView, StepView } from "@/lib/views";
import type { DiagramCard } from "@/models/DiagramCard";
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
}

// One step of an execution's diagram, in the agent card look the Flows canvas shares (agent-card.css): the agent's name in
// its colour, the step's status and time, and its runs as dots. A click opens the step's task once it has one.
export function StepCard({ card, step, runs, executionStatus, label, color }: StepCardProps) {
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
    <div className={stepCardClass(look.tone, look.dimmed, taskUrl !== null)} style={style} onClick={openTask} onKeyDown={openTaskOnEnter} role={taskUrl === null ? undefined : "link"} tabIndex={taskUrl === null ? undefined : 0}>
      <span className="agent-card-name">{label}</span>
      <span className="agent-card-line">{look.line}</span>
      <RunDots runs={runs} />
    </div>
  );
}

function stepCardClass(tone: string, dimmed: boolean, linked: boolean): string {
  return ["agent-card", "exec-step", tone, dimmed ? "dimmed" : "", linked ? "linked" : ""].filter(Boolean).join(" ");
}
