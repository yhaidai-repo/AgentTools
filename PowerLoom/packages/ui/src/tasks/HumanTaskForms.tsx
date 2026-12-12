"use client";

import { doneInPowerLoom } from "@powerloom/core/src/stepTargets/savedStepAnswers";
import { useState } from "react";
import { hasControlForEveryStep } from "../lib/hasControlForEveryStep";
import type { StepTargetActions } from "../models/StepTargetActions";
import type { StepTargetCard } from "../models/StepTargetCard";
import { CloseItemForm, type CloseItemFormProps } from "./CloseItemForm";
import { StepTargetPanel } from "./stepTargets/StepTargetPanel";

interface HumanTaskFormsProps {
  heading: string;
  cards: (StepTargetCard | null)[];
  actions: StepTargetActions;
  closeForm: CloseItemFormProps;
}

// A person's task whose steps change PowerLoom: the controls first, then the close form. Saving a control writes
// "Done in PowerLoom: …" into that step's answer; when every step has a control and all are saved, the task closes as
// Done at once (user decision 2026-12-13).
export function HumanTaskForms({ heading, cards, actions, closeForm }: HumanTaskFormsProps) {
  const [saved, setSaved] = useState<Record<number, string>>({});
  function remember(stepIndex: number, message: string) {
    setSaved((current) => ({ ...current, [stepIndex]: doneInPowerLoom(message) }));
  }

  return (
    <>
      <h2>Change it here</h2>
      <StepTargetPanel itemId={closeForm.itemId} cards={cards} actions={actions} onSaved={remember} />
      <h2>{heading}</h2>
      <CloseItemForm {...closeForm} savedAnswers={saved} submitWhenComplete={hasControlForEveryStep(cards)} />
    </>
  );
}
