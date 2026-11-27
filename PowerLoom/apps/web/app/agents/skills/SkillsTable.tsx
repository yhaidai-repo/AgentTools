import type { AgentColorSource } from "@powerloom/ui";
import Link from "next/link";
import { Fragment } from "react";
import { AgentDots } from "@/components/AgentDots";
import { Panel } from "@/components/Panel";
import { TimeAgo } from "@/components/TimeAgo";
import { formatTokens } from "@/lib/format";
import type { SkillGroup } from "./models/SkillGroup";
import type { SkillListRow } from "./models/SkillListRow";

export function SkillsTable({ groups, palette }: { groups: SkillGroup[]; palette: AgentColorSource[] }) {
  return (
    <Panel title={<span>Skills <small>name · description · category; tokens are estimates</small></span>} table>
      <table className="data-table vault-table skills-table">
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
              <tr className="tool-group-row"><th colSpan={5}>{group.folderLabel} · {group.category}</th></tr>
              {group.rows.map((row) => <SkillRow key={row.name} row={row} palette={palette} />)}
            </Fragment>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function SkillRow({ row, palette }: { row: SkillListRow; palette: AgentColorSource[] }) {
  return (
    <tr>
      <td className="title">
        <Link href={`/skills/${encodeURIComponent(row.name)}`}>{row.name}</Link>
        <span className="skill-facts">
          <span className="source-tag">{row.category}</span>
          <span className="note-path" title={row.description}>{row.description || "No description"}</span>
        </span>
      </td>
      <td className="col-agents"><AgentDots agents={row.agents} palette={palette} /></td>
      <td className="col-loads num">
        {row.loads}
        <small className="skill-last-load">{row.lastLoadedAt ? <TimeAgo date={row.lastLoadedAt} /> : "not loaded"}</small>
      </td>
      <td className="col-tokens num">~{formatTokens(row.alwaysTokens)}</td>
      <td className="col-tokens num">~{formatTokens(row.onUseTokens)}</td>
    </tr>
  );
}
