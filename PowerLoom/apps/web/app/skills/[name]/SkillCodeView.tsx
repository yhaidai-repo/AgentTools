"use client";

import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useEffect, useRef } from "react";
import type { SkillProblem } from "@/app/agents/skills/models/SkillProblem";
import type { SkillViewLanguage } from "@/app/agents/skills/models/SkillViewLanguage";
import { editorExtensions } from "./editor/editorExtensions";
import { showProblems } from "./editor/problemMarks";
import { replaceText } from "./editor/typedText";

interface SkillCodeViewProps {
  text: string;
  language: SkillViewLanguage;
  label: string;
  /** Shown in a "skill" view only, ordered by line. */
  problems?: SkillProblem[];
  /** Without it the view is read-only. */
  onChange?: (text: string) => void;
}

// A file's text in CodeMirror. One editor per mount: its language and whether it can be typed in are fixed then, so the
// caller keys it by what it shows.
export function SkillCodeView({ text, language, label, problems, onChange }: SkillCodeViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const change = useRef(onChange);

  useEffect(() => {
    change.current = onChange;
  });

  useEffect(() => {
    const report = change.current ? (typed: string) => change.current?.(typed) : undefined;
    const state = EditorState.create({ doc: text, extensions: editorExtensions({ language, label, report }) });
    const editor = new EditorView({ parent: host.current!, state });

    view.current = editor;

    return () => editor.destroy();
  }, []);

  useEffect(() => replaceText(view.current!, text), [text]);

  useEffect(() => {
    if (problems) {
      showProblems(view.current!, problems);
    }
  }, [problems]);

  return <div className="skill-code" ref={host} />;
}
