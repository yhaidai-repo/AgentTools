"use client";

import { useActionState } from "react";
import { ResultLine } from "@/components/ResultLine";
import { confirmedClick } from "@/lib/confirmSubmit";
import type { ActionResult } from "@/models/ActionResult";
import { removeSkill } from "./actions";

export function RemoveButton({ name, hash }: { name: string; hash: string }) {
  const [result, action, isRemoving] = useActionState<ActionResult | null, FormData>(removeSkill, null);
  const question = { title: `Remove ${name}?`, message: "Its whole folder moves to the .trash of its skills folder, and PowerLoom keeps the SKILL.md as a revision.", confirmLabel: "Remove", isDanger: true };

  return (
    <form action={action} className="actions page-action">
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="hash" value={hash} />
      <ResultLine result={result} />
      <button type="submit" className="secondary" disabled={isRemoving} onClick={(event) => confirmedClick(event, question)}>{isRemoving ? "Removing…" : "Remove"}</button>
    </form>
  );
}
