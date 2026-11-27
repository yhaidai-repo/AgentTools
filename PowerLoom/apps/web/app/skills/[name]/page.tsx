import { dirname } from "node:path";
import { notFound } from "next/navigation";
import type { SkillPageData } from "@/app/agents/skills/models/SkillPageData";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { LocalTime } from "@/components/LocalTime";
import type { ShippedSkill } from "@powerloom/core";
import { pageUrl } from "@/lib/pageUrl";
import { SKILL_FILE_NAME, skillParts } from "@/lib/skillParts";
import type { Crumb } from "@/models/Crumb";
import { RemoveButton } from "./RemoveButton";
import { RestoreButton } from "./RestoreButton";
import { SkillEditor } from "./SkillEditor";
import { SkillFilesPanel } from "./SkillFilesPanel";
import { SkillFileViewer } from "./SkillFileViewer";
import { viewSkillFile } from "./skillFolderFiles";
import { loadSkillPage } from "./skillPageData";
import { SkillSheet } from "./SkillSheet";
import { skillUsedFiles } from "./usedFiles";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ name: string }>; searchParams: Promise<{ agent?: string; file?: string }> };

// One existing skill: where it lives, which agents use it, its SKILL.md to edit, and the versions saves replaced.
export default async function SkillPage({ params, searchParams }: PageProps) {
  const { name } = await params;
  const { agent: fromAgent, file } = await searchParams;
  const data = await loadSkillPage(decodeURIComponent(name));

  if (!data) {
    notFound();
  }

  const { skill, hash, facts } = data;
  const isEditable = data.folder?.editable ?? false;
  const shownFile = file && file !== SKILL_FILE_NAME ? await viewSkillFile(dirname(skill.path), facts.files, file) : null;
  const hrefOf = (path?: string) => pageUrl(`/skills/${encodeURIComponent(skill.name)}`, { agent: fromAgent, file: path });

  return (
    <>
      <Breadcrumbs crumbs={crumbsOf(skill.name, fromAgent)} />
      <div className="page-head">
        <h1>Skill: {skill.name}</h1>
        {isEditable && !data.shipped && <RemoveButton name={skill.name} hash={hash} />}
      </div>
      <SkillChips data={data} />
      <ShippedNote shipped={data.shipped} />
      {shownFile && <SkillFileViewer view={shownFile} backHref={hrefOf()} />}
      {/* Hidden rather than removed while a file is open, so unsaved typing stays. */}
      <div hidden={shownFile !== null}>
        {isEditable ? <Editable data={data} /> : <ViewOnly data={data} />}
      </div>
      <SkillFilesPanel files={skillUsedFiles(skill.content, facts)} hrefOf={hrefOf} />
      <EarlierVersions data={data} isEditable={isEditable} />
    </>
  );
}

function crumbsOf(name: string, fromAgent: string | undefined): Crumb[] {
  const above = fromAgent ? { label: `${fromAgent} config`, href: `/agents/${fromAgent}/config` } : { label: "Skills", href: "/agents?tab=skills" };

  return [{ label: "Agents", href: "/agents" }, above, { label: name }];
}

function SkillChips({ data }: { data: SkillPageData }) {
  const category = skillParts(data.skill.content).category;

  return (
    <div className="chips">
      <span className="chip">folder: {data.folder?.hostPath ?? data.skill.folder}</span>
      <span className="chip">category: {category ?? "Other"}</span>
      <span className="chip">used by: {data.usedBy.length > 0 ? data.usedBy.join(", ") : "no agent (PBIs may add it)"}</span>
    </div>
  );
}

// A shipped skill runs on the shipped text after every upgrade that changes it; an edit it replaced is an earlier version.
function ShippedNote({ shipped }: { shipped: ShippedSkill | null }) {
  if (!shipped?.replacedRevisionId) {
    return null;
  }

  return <p className="field-hint">An upgrade on <LocalTime date={shipped.appliedAt} /> put the shipped text back; the edited one is kept below as an earlier version to restore.</p>;
}

function Editable({ data }: { data: SkillPageData }) {
  return (
    <>
      <p className="muted">Edits apply to every agent and PBI that loads this skill, from their next run. The previous version is kept below.</p>
      <SkillEditor name={data.skill.name} content={data.skill.content} hash={data.hash} facts={data.facts} />
    </>
  );
}

// Not one of PowerLoom's own skills (e.g. a personal Claude Code skill): PowerLoom only shows it.
function ViewOnly({ data }: { data: SkillPageData }) {
  return (
    <>
      <p className="muted">View only: PowerLoom edits its own skills and yours, not this folder&apos;s. Edit this one where it lives.</p>
      <SkillSheet facts={data.facts} text={data.skill.content} />
    </>
  );
}

function EarlierVersions({ data, isEditable }: { data: SkillPageData; isEditable: boolean }) {
  return (
    <>
      <h2>Earlier versions</h2>
      {data.revisions.length === 0 ? <p className="muted">None yet.</p> : (
        <ul>
          {data.revisions.map((revision) => (
            <li key={revision.id}>
              <details>
                <summary>Replaced <LocalTime date={revision.savedAt} /></summary>
                <pre>{revision.content}</pre>
                {isEditable && <RestoreButton name={data.skill.name} revisionId={revision.id} hash={data.hash} />}
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
