import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { foldGutter, foldKeymap, HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { lintGutter } from "@codemirror/lint";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { SkillViewLanguage } from "@/app/agents/skills/models/SkillViewLanguage";
import { frontmatterBlock } from "./frontmatterBlock";
import { loadingLevels } from "./loadingLevels";
import { problemLabels } from "./problemMarks";
import { onTypedText } from "./typedText";

const highlight = HighlightStyle.define([
  { tag: tags.heading, color: "var(--text)", fontWeight: "700" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: [tags.link, tags.url], color: "var(--accent)" },
  { tag: tags.monospace, color: "var(--accent-2)" },
  { tag: [tags.processingInstruction, tags.meta, tags.comment, tags.contentSeparator], color: "var(--faint)" },
]);

interface EditorSetup {
  language: SkillViewLanguage;
  label: string;
  /** Gets the text after each change the user types; without it the view is read-only. */
  report?: (text: string) => void;
}

// The look is in styles/skills.css; headings fold (the Markdown language brings that).
export function editorExtensions({ language, label, report }: EditorSetup): Extension[] {
  return [
    language === "skill" ? [lintGutter(), loadingLevels, problemLabels] : [],
    lineNumbers(),
    foldGutter(),
    history(),
    keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap]),
    language === "text" ? [] : markdown({ base: markdownLanguage, extensions: [frontmatterBlock] }),
    syntaxHighlighting(highlight),
    EditorView.lineWrapping,
    EditorView.darkTheme.of(true),
    EditorView.contentAttributes.of({ "aria-label": label }),
    report ? onTypedText(report) : EditorState.readOnly.of(true),
  ];
}
