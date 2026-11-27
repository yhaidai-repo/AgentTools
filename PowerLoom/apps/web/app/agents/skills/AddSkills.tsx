"use client";

import { useState } from "react";
import { NewSkillForm } from "./NewSkillForm";
import { SkillUploadForm } from "./SkillUploadForm";

type AddForm = "new" | "upload";

// New skill and Upload both write into the user's skills folder; a button opens its form, a second click closes it.
export function AddSkills({ categories, hasUserFolder }: { categories: string[]; hasUserFolder: boolean }) {
  const [open, setOpen] = useState<AddForm | null>(null);
  const toggle = (form: AddForm) => setOpen(open === form ? null : form);

  if (!hasUserFolder) {
    return <p className="field-hint">To add skills here, set your skills folder (SKILLS_PATH in .env).</p>;
  }

  return (
    <div className="add-skills">
      <div className="actions">
        <button type="button" className="secondary" aria-expanded={open === "new"} onClick={() => toggle("new")}>New skill</button>
        <button type="button" className="secondary" aria-expanded={open === "upload"} onClick={() => toggle("upload")}>Upload</button>
      </div>
      {open === "new" && <NewSkillForm categories={categories} />}
      {open === "upload" && <SkillUploadForm />}
    </div>
  );
}
