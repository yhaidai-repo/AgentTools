import { WidgetType } from "@codemirror/view";
import type { SkillProblem } from "@/app/agents/skills/models/SkillProblem";

// A line's first problem, short, after its text; "+N" says there are more (the gutter icon's tooltip lists them).
export class ProblemLabelWidget extends WidgetType {
  constructor(private readonly problem: SkillProblem, private readonly more: number) {
    super();
  }

  eq(other: ProblemLabelWidget): boolean {
    return other.problem.message === this.problem.message && other.problem.severity === this.problem.severity && other.more === this.more;
  }

  toDOM(): HTMLElement {
    const label = document.createElement("span");

    label.className = `skill-problem-label ${this.problem.severity}`;
    label.textContent = this.more > 0 ? `${this.problem.message} +${this.more}` : this.problem.message;

    return label;
  }
}
