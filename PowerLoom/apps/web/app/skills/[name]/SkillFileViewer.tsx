import Link from "next/link";
import type { SkillFileView } from "@/app/agents/skills/models/SkillFileView";
import { Panel } from "@/components/Panel";
import { isMarkdownFile, SKILL_FILE_NAME } from "@/lib/skillParts";
import { SkillCodeView } from "./SkillCodeView";

// One of the skill's other files, read-only in the viewer the SKILL.md uses.
export function SkillFileViewer({ view, backHref }: { view: SkillFileView; backHref: string }) {
  return (
    <Panel title={<span><code>{view.path}</code> <small>read only</small></span>} aside={<Link href={backHref} scroll={false}>← {SKILL_FILE_NAME}</Link>}>
      {view.text === null
        ? <p className="hint">{view.note}</p>
        : <SkillCodeView key={view.path} language={isMarkdownFile(view.path) ? "markdown" : "text"} label={view.path} text={view.text} />}
    </Panel>
  );
}
