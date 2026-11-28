import type { AgentColorSource } from "@powerloom/ui";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Fragment } from "react";
import { AgentDots } from "@/components/AgentDots";
import { Panel } from "@/components/Panel";
import { TimeAgo } from "@/components/TimeAgo";
import { formatTokens } from "@/lib/format";
import type { SkillGroup } from "./models/SkillGroup";
import type { SkillListRow } from "./models/SkillListRow";

// Each category is a coloured band with its skills under it (user, 2026-11-28: categories must stand apart and the text be
// readable), so a row no longer repeats its category.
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
          {groups.map((group) => (
            <Fragment key={`${group.folderLabel}/${group.category}`}>
              <GroupRow group={group} />
              {group.rows.map((row) => <SkillRow key={row.name} row={row} color={group.color} palette={palette} />)}
            </Fragment>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function GroupRow({ group }: { group: SkillGroup }) {
  const count = group.rows.length;

  return (
    <tr className="skill-group-row" style={{ "--category": group.color } as CSSProperties}>
      <th colSpan={5}>
        <span className="skill-group-name">{group.category}</span>
        <span className="skill-group-count">{count === 1 ? "1 skill" : `${count} skills`}</span>
        <span className="source-tag">{group.folderLabel}</span>
      </th>
    </tr>
  );
}

function SkillRow({ row, color, palette }: { row: SkillListRow; color: string; palette: AgentColorSource[] }) {
  return (
    <tr className="skill-row" style={{ "--category": color } as CSSProperties}>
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
