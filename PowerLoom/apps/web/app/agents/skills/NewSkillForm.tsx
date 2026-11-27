"use client";

import { useActionState } from "react";
import { KeptForm } from "@/components/KeptForm";
import { ResultLine } from "@/components/ResultLine";
import type { ActionResult } from "@/models/ActionResult";
import { createSkill } from "./actions";

// A skill in the user's folder; once created, its page opens.
export function NewSkillForm({ categories }: { categories: string[] }) {
  const [result, action, isCreating] = useActionState<ActionResult | null, FormData>(createSkill, null);

  return (
    <KeptForm action={action} className="card add-skill-form">
      <label>Name<input name="name" required maxLength={80} placeholder="lower-case letters, digits and dashes" /></label>
      <label>Description<input name="description" required maxLength={400} placeholder="What it does, and when to use it" /></label>
      <label>Category<input name="category" maxLength={40} list="skill-categories" placeholder="e.g. engineering (optional)" /></label>
      <datalist id="skill-categories">
        {categories.map((category) => <option key={category} value={category} />)}
      </datalist>
      <label>Body<textarea name="body" required rows={12} placeholder="Markdown: checklists, rules, examples" spellCheck={false} /></label>
      <div className="actions">
        <button type="submit" disabled={isCreating}>{isCreating ? "Creating…" : "Create skill"}</button>
        <ResultLine result={result} />
      </div>
    </KeptForm>
  );
}
