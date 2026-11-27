# Answer forms

A human task, question or finding can carry a small form of preset controls instead of free text. The agent that creates the
item declares it; the person fills it in; the next run reads the answers by reference.

## The form

`local_item.data.form` = `{ "fields": [ … ] }`, one to 20 fields:

| Property | |
|---|---|
| `id` | letters, digits, `-`, `_`; starts with a letter; unique in the form |
| `label` | what the person sees and the agent reads back (at most 120 characters); unique in the form (answers are read back by label) |
| `kind` | `select`, `multiselect`, `switch`, `checkbox`, `buttons`, `text`, `number` |
| `options` | the choices of `select`, `multiselect` (2 to 20) and `buttons` (2 to 6); none for the other kinds |
| `required` | a required checkbox must be ticked; a `buttons` field is always required |
| `default` | the value when the field is left out: an option, a list of options, true/false, a text, a number; none for `buttons` |

A `buttons` field submits the form on click, so a form has at most one and no separate submit button. Every form also keeps an
optional free-text **comment**.

A human task from before forms (`data.steps`, each with a text answer) has the same form without a stored one: one `text` field
per step (`step1`, `step2`, …, labelled with the step's action; a repeated label gets " (2)", " (3)"), so old items answer and read the same way.
A stored form that is not valid counts as none, in C# and TS alike: the item is answered with text.

## Who checks what

| When | Where | How |
|---|---|---|
| An agent creates the item | the tool (`hand_off` to a person, `create_question`, `record_finding`) | `validateForm` (`packages/core`): the agent gets the problem and retries |
| An item is created by the backend | `HumanTasks.CreateAsync` | `AnswerForms.ProblemOfNewItem` |
| The item is answered | `ItemClosing` (`POST /api/items/{id}/close`, also the dry run) | the stored form is read again; `FormAnswerChecker` checks ids, kinds, options and required fields |

The two checkers (`AnswerForms` in C#, `validateForm` in TS) follow the same rules and numbers (`FormLimits`, `FORM_LIMITS`).

## Answering

A dismissal or a cancellation takes no answers: any sent with one (a form fills in its switches and defaults) are ignored.

`item_close` (MCP) and `POST /api/items/{id}/close` take `answers` as `{fieldId: value}` (a string for `select` and `buttons`, a
list of options for `multiselect`, true/false for `switch` and `checkbox`, a string, a number), and the comment as `resolution`
(`comment` in the MCP tool). The answer is stored in `data.answer` = `{ values, comment, by, at }` (only the fields that have a
value; a left-out field takes its default). The item's `resolution` column also gets the answers as `### <n>. <label>` sections
(and `### Note` for the comment), the format the hand-off gate and older readers know.

## Reading answers

- **The note** (`human-task.md`): `label → value` lines under `## Answer`, then the comment, who and when. While the item is open,
  the fields of the form are listed.
- **`ref_read`** on the item: `form` and `answer` (`{answers: {label: value}, comment, by, at}`).
- **`<existing-items>`** in the PBI context: `Form:` lines while open, `Answer:` with `label → value` lines (and `Comment →`) once
  answered. A finding is listed there when it has a form.

UI: one shared component, `AnswerFormFields` (`packages/ui/src/answerForm`), draws the form on the item page in Flow and in
Management (`CloseItemForm`): a select in a labelled field, a multiselect as toggle chips, a switch, a checkbox, a text box and
a number input, then the optional comment. A `buttons` field is drawn in the form's row of buttons (`AnswerButtons`), after the
comment, and its buttons submit the form; Enter in an input never does, and the steps of a task with a form show above it as
instructions. Dismiss and Cancel send no answers.
In an execution's list in Flow, an open human task, question or finding opens in place (`InlineItem`: its text and this same form) and is answered or dismissed there; a required field left empty is pointed at before the answer is sent (`missingAnswers`).
