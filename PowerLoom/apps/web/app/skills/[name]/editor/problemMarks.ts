import { setDiagnostics, type Diagnostic } from "@codemirror/lint";
import { StateEffect, StateField, type Range, type Text } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import type { SkillProblem } from "@/app/agents/skills/models/SkillProblem";
import { ProblemLabelWidget } from "./ProblemLabelWidget";

const setLabels = StateEffect.define<SkillProblem[]>();

// The short label after each line that has a problem.
export const problemLabels = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(labels, transaction) {
    const change = transaction.effects.find((effect) => effect.is(setLabels));

    return change ? labelsOf(transaction.state.doc, change.value as SkillProblem[]) : labels.map(transaction.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

// The gutter icons (lint diagnostics) and the inline labels; the problems come ordered by line, the most severe first.
export function showProblems(view: EditorView, problems: SkillProblem[]): void {
  const diagnostics = problems.map((problem) => diagnosticOf(view.state.doc, problem));

  view.dispatch(setDiagnostics(view.state, diagnostics), { effects: setLabels.of(problems) });
}

// A point at the line's start: the gutter marks the line without a squiggle under its text.
function diagnosticOf(text: Text, problem: SkillProblem): Diagnostic {
  const { from } = lineOf(text, problem);

  return { from, to: from, severity: problem.severity, message: problem.message };
}

function labelsOf(text: Text, problems: SkillProblem[]): DecorationSet {
  const ends = [...new Set(problems.map((problem) => lineOf(text, problem).to))];

  return Decoration.set(ends.map((end) => labelAt(end, problems.filter((problem) => lineOf(text, problem).to === end))), true);
}

function labelAt(end: number, problems: SkillProblem[]): Range<Decoration> {
  return Decoration.widget({ widget: new ProblemLabelWidget(problems[0], problems.length - 1), side: 1 }).range(end);
}

// The text may have moved on since the problems were found.
function lineOf(text: Text, problem: SkillProblem) {
  return text.line(Math.min(Math.max(problem.line, 1), text.lines));
}
