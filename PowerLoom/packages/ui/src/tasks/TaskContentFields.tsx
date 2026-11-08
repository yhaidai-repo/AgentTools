import { Field } from "../components/Field";
import { FileInput } from "../components/FileInput";
import { RepoChoices } from "../components/RepoChoices";
import type { TaskContentFieldsProps } from "../models/TaskContentFieldsProps";

const NO_VALUES = { title: "", description: "", acceptanceCriteria: "", repos: [] };

// What a new task says, in New PBI's two columns (user decision 2026-10-18): title, description and acceptance criteria
// on the left; repositories and files on the right, with the caller's own panels over and under them. The fields are
// named inputs, so a form posts them as FormData; `missingTaskFields` tells which are empty. The Run dialog of the Flow
// app and Management's New task form show the same fields.
export function TaskContentFields({ values = NO_VALUES, problems = {}, repos, settingsHref, accept, guide, sideTop, sideBottom }: TaskContentFieldsProps) {
  return (
    <>
      <div className="panel new-pbi-main">
        <Field label="Title" problem={problems.title}><input name="title" className="title-input" defaultValue={values.title} maxLength={120} placeholder="What the agent should do, in one line" aria-invalid={Boolean(problems.title)} /></Field>
        <Field label="Description" hint="what to do" problem={problems.description}><textarea name="description" defaultValue={values.description} rows={7} aria-invalid={Boolean(problems.description)} /></Field>
        {guide}
        <Field label="Acceptance criteria" hint="when it is done" problem={problems.acceptanceCriteria}><textarea name="acceptanceCriteria" defaultValue={values.acceptanceCriteria} rows={5} placeholder="Names the cause, with the code or log that shows it." aria-invalid={Boolean(problems.acceptanceCriteria)} /></Field>
      </div>
      <div>
        {sideTop}
        {repos && <RepoChoices repos={repos} checked={values.repos} settingsHref={settingsHref} problem={problems.repos} />}
        {accept && (
          <div className="panel new-pbi-side">
            <span className="field-label">Files <small>optional; the agent reads them</small></span>
            <FileInput name="file" accept={accept} />
          </div>
        )}
        {sideBottom}
      </div>
    </>
  );
}
