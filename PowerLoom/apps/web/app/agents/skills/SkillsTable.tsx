import type { AgentColorSource } from "@powerloom/ui";
import Link from "next/link";
import { Fragment } from "react";
import { AgentDots } from "@/components/AgentDots";
import { Panel } from "@/components/Panel";
import { TableBandRow, bandStyle } from "@/components/TableBandRow";
import { TimeAgo } from "@/components/TimeAgo";
import { categoryColorOf } from "@/lib/categoryColors";
import { formatTokens } from "@/lib/format";
import type { SkillGroup } from "./models/SkillGroup";
import type { SkillListRow } from "./models/SkillListRow";
import { NO_CATEGORY } from "./skillList";

const COLUMNS = 5;

interface SkillsTableProps {
  groups: SkillGroup[];
  /** Every category in use, so a category's tag keeps its colour whatever the filter. */
  categories: string[];
  palette: AgentColorSource[];
}

// A band per audience (user, 2026-11-29: agent playbooks, PowerLoom tools, external), each skill with its category as a
// coloured tag (not in the playbooks band: the Agents column says whose they are, user 2026-11-30) and, outside PowerLoom's folder, the folder it comes from. "Skill" is said once, in the title: the first
// column's head is for screen readers only and a band shows its bare count (user, 2026-11-29).
export function SkillsTable({ groups, categories, palette }: SkillsTableProps) {
  return (
    <Panel title={<span>Skills <small>by who they are for; tokens are estimates</small></span>} table>
      <table className="data-table skills-table">
        <thead>
          <tr>
            <th><span className="visually-hidden">Skill</span></th>
            <th className="col-agents" title="Solid dots: agents that list the skill. Hollow dots: agents that loaded it in the period without listing it">Agents</th>
            <th className="col-loads num" title="Loads by agents in the period, and the last one">Loads</th>
            <th className="col-tokens num" title="The description, always in an agent's context">Always</th>
            <th className="col-tokens num" title="The body, loaded when the skill is used">On use</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <Fragment key={group.audience}>
              <TableBandRow name={group.label} count={String(group.rows.length)} note={group.note} color={group.color} colSpan={COLUMNS} />
              {group.rows.map((row) => <SkillRow key={row.name} row={row} color={group.color} categories={group.showsCategory ? categories : null} palette={palette} />)}
            </Fragment>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function SkillRow({ row, color, categories, palette }: { row: SkillListRow; color: string; categories: string[] | null; palette: AgentColorSource[] }) {
  return (
    <tr className="table-band-member" style={bandStyle(color)}>
      <td className="title">
        <Link href={`/skills/${encodeURIComponent(row.name)}`} className="skill-name">{row.name}</Link>
        {categories && row.category !== NO_CATEGORY && <span className="skill-category" title="Category" style={bandStyle(categoryColorOf(categories, row.category, NO_CATEGORY))}>{row.category}</span>}
        {row.folderSource !== "powerloom" && <span className="skill-folder">{row.folderLabel}</span>}
        <p className={row.description ? "skill-description" : "skill-description missing"} title={row.description}>{row.description || "No description"}</p>
      </td>
      <td className="col-agents"><AgentDots agents={row.holders} unlisted={row.loaders} palette={palette} /></td>
      <LoadsCell row={row} />
      <td className="col-tokens num">~{formatTokens(row.alwaysTokens)}</td>
      <td className="col-tokens num">~{formatTokens(row.onUseTokens)}</td>
    </tr>
  );
}

// A skill loaded in the period stands out; one never loaded recedes, since paying its description for nothing is the
// thing to notice.
function LoadsCell({ row }: { row: SkillListRow }) {
  return (
    <td className={row.loads > 0 ? "col-loads num loaded" : "col-loads num"}>
      {row.loads}
      <small className="skill-last-load">{row.lastLoadedAt ? <TimeAgo date={row.lastLoadedAt} /> : "not loaded"}</small>
    </td>
  );
}
