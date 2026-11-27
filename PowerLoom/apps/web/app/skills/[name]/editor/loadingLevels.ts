import { StateField, type Range, type Text } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import type { LineRange } from "@/app/agents/skills/models/LineRange";
import type { SkillLink } from "@/app/agents/skills/models/SkillLink";
import { skillParts } from "@/lib/skillParts";

const frontmatterLine = Decoration.line({ class: "cm-frontmatter-line" });
const bodyLine = Decoration.line({ class: "cm-body-line" });
const skillLink = Decoration.mark({ class: "cm-skill-link" });

// A stripe per line by when agents load it (frontmatter always, body on use) and an underline on each file link.
export const loadingLevels = StateField.define<DecorationSet>({
  create: (state) => levelsOf(state.doc),
  update: (levels, transaction) => (transaction.docChanged ? levelsOf(transaction.state.doc) : levels),
  provide: (field) => EditorView.decorations.from(field),
});

function levelsOf(text: Text): DecorationSet {
  const parts = skillParts(text.toString());
  const marks = [
    ...stripes(text, parts.frontmatter, frontmatterLine),
    ...stripes(text, parts.body, bodyLine),
    ...parts.links.map((link) => underline(text, link)),
  ];

  return Decoration.set(marks, true);
}

function stripes(text: Text, lines: LineRange | null, stripe: Decoration): Range<Decoration>[] {
  if (!lines) {
    return [];
  }

  return Array.from({ length: lines.to - lines.from + 1 }, (_, index) => stripe.range(text.line(lines.from + index).from));
}

function underline(text: Text, link: SkillLink): Range<Decoration> {
  const from = text.line(link.line).from;

  return skillLink.range(from + link.start, from + link.end);
}
