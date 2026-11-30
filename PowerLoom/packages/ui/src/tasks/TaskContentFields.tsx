import { Field } from "../components/Field";
import { FileInput } from "../components/FileInput";
import { RepoChoices } from "../components/RepoChoices";
import { TASK_TITLE_MAX, longTitleProblem } from "../lib/taskTitle";
import { textFieldProps } from "../lib/textFieldProps";
import type { TaskContentFieldsProps } from "../models/TaskContentFieldsProps";

const NO_VALUES = { title: "", description: "", repos: [] };

// What a new task says, in New PBI's two columns (user decision 2026-10-18): title and description (one short
// instruction; a task has no acceptance criteria, its PBI's are the only ones) on the left; repositories and files on
// the right, with the caller's own panels over and under them. The fields are named inputs, so a form posts them as
// FormData; `missingTaskFields` tells which are empty. The Run dialog of the Flow app and Management's New task form show
// the same fields.
export function TaskContentFields({ values = NO_VALUES, problems = {}, repos, repoNote, settingsHref, accept, guide, sideTop, sideBottom, text }: TaskContentFieldsProps) {
  const titleProblem = problems.title ?? longTitleProblem(text?.value.title ?? values.title);

  return (
    <>
      <div className="panel new-pbi-main">
        <Field label="Title" problem={titleProblem}><input name="title" className="title-input" {...textFieldProps("title", values.title, text)} maxLength={TASK_TITLE_MAX} placeholder="What the agent should do, in one line" aria-invalid={Boolean(titleProblem)} /></Field>
        <Field label="Description" hint="what to do" problem={problems.description}><textarea name="description" {...textFieldProps("description", values.description, text)} rows={7} aria-invalid={Boolean(problems.description)} /></Field>
        {guide}
      </div>
      <div className="new-pbi-aside">
        {sideTop}
        {repos && <RepoChoices repos={repos} checked={values.repos} settingsHref={settingsHref} problem={problems.repos} note={repoNote} />}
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
