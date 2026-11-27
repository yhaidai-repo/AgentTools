"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/models/ActionResult";
import type { SkillFacts } from "@/app/agents/skills/models/SkillFacts";
import { saveSkill } from "./actions";
import { KeptForm } from "@/components/KeptForm";
import { EditorConflictNotice } from "@/components/EditorConflictNotice";
import { ResultLine } from "@/components/ResultLine";
import { useVersionedEditor } from "@/lib/useVersionedEditor";
import { SkillSheet } from "./SkillSheet";

// The whole SKILL.md, frontmatter included; `hash` is what the page loaded, so a save over someone else's change is refused.
export function SkillEditor({ name, content, hash, facts }: { name: string; content: string; hash: string; facts: SkillFacts }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveSkill, null);
  const editor = useVersionedEditor(name, content, hash);

  return (
    <KeptForm action={action} className="skill-form">
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="hash" value={editor.baseline} />
      <input type="hidden" name="content" value={editor.text} />
      <SkillSheet facts={facts} text={editor.text} onChange={editor.edit} />
      <EditorConflictNotice conflict={editor.conflict} loadLatest={editor.loadLatest} />
      <div className="actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save skill"}</button>
        <ResultLine result={result} />
      </div>
    </KeptForm>
  );
}
