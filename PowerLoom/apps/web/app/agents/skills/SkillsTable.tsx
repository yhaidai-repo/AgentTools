import type { AgentColorSource } from "@powerloom/ui";
import Link from "next/link";
import { Fragment } from "react";
import { AgentDots } from "@/components/AgentDots";
import { Panel } from "@/components/Panel";
import { TableBandRow, bandStyle } from "@/components/TableBandRow";
import { TableSectionRow } from "@/components/TableSectionRow";
import { TimeAgo } from "@/components/TimeAgo";
import { formatTokens } from "@/lib/format";
import { countText, sectionSize, startsSection } from "@/lib/tableBands";
import type { SkillGroup } from "./models/SkillGroup";
import type { SkillListRow } from "./models/SkillListRow";

const COLUMNS = 5;

const folderOf = (group: SkillGroup) => group.folderLabel;

// Each folder is named once and each category is a coloured band with its skills under it (user, 2026-11-28: categories
// must stand apart, the text be readable and no row repeat what its group says).
export function SkillsTable({ groups, palette }: { groups: SkillGroup[]; palette: AgentColorSource[] }) {
  return (
    <Panel title={<span>Skills <small>by folder and category; tokens are estimates</small></span>} table>
      <table className="data-table skills-table">
        <thead>
          <tr>
            <th>Skill</th>
            <th className="col-agents">Agents</th>
            <th className="col-loads num" title="Loads by agents in the period, and the last one">Loads</th>
            <th className="col-tokens num" title="The description, always in an agent's context">Always</th>
            <th className="col-tokens num" title="The body, loaded when the skill is used">On use</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group, index) => (
            <Fragment key={`${group.folderLabel}/${group.category}`}>
              {startsSection(groups, index, folderOf) && <TableSectionRow label={group.folderLabel} count={countText(sectionSize(groups, group.folderLabel, folderOf), "skill")} colSpan={COLUMNS} />}
              <TableBandRow name={group.category} count={countText(group.rows.length, "skill")} color={group.color} colSpan={COLUMNS} />
              {group.rows.map((row) => <SkillRow key={row.name} row={row} color={group.color} palette={palette} />)}
            </Fragment>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function SkillRow({ row, color, palette }: { row: SkillListRow; color: string; palette: AgentColorSource[] }) {
  return (
    <tr className="table-band-member" style={bandStyle(color)}>
      <td className="title">
        <Link href={`/skills/${encodeURIComponent(row.name)}`} className="skill-name">{row.name}</Link>
        <p className={row.description ? "skill-description" : "skill-description missing"} title={row.description}>{row.description || "No description"}</p>
      </td>
      <td className="col-agents"><AgentDots agents={row.agents} palette={palette} /></td>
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
