import { userSkillsRoot } from "@powerloom/core";
import { loadAgentColors } from "@/lib/loadAgentColors";
import type { ReactNode } from "react";
import { LinkPicker } from "@/components/LinkPicker";
import { PeriodPicker } from "@/components/PeriodPicker";
import { getAgentConfig } from "@/lib/agentConfig";
import { agentsUrl } from "@/lib/agentsUrl";
import { getDb } from "@/lib/db";
import { periodStart } from "@/lib/periodStart";
import { periodOf } from "@/lib/ranges";
import { skillFolders } from "@/lib/skills";
import { loadSkillUsage } from "@/lib/skillUsage";
import { AddSkills } from "./skills/AddSkills";
import { categoriesOf, matchingSkills, skillGroups } from "./skills/skillGroups";
import { loadSkillRows, NO_CATEGORY } from "./skills/skillList";
import { SkillsTable } from "./skills/SkillsTable";

type SkillsParams = { range?: string; q?: string; category?: string };

// The skills agents can load, by who they are for, with who uses each, how often it was loaded and what it costs
// (user decision 2026-11-27).
export async function SkillsTab({ vault, params, tabs }: { vault: string; params: SkillsParams; tabs: ReactNode }) {
  const range = periodOf(params.range);
  const folders = await skillFolders();
  const agents = await getAgentConfig().list();
  const usage = await loadSkillUsage(getDb(), vault, await periodStart(range, vault));
  const rows = await loadSkillRows(folders, agents, usage);
  const categories = categoriesOf(rows);
  const category = categories.find((choice) => choice === params.category) ?? "";
  const search = (params.q ?? "").trim();
  const shown = matchingSkills(rows, search, category);
  const keep = { tab: "skills", range, q: search, category };
  const categoryChoices = ["", ...categories].map((choice) => ({ key: choice, label: choice || "All categories", href: agentsUrl({ ...keep, category: choice }) }));

  return (
    <>
      <div className="tab-bar">
        {tabs}
        <div className="tab-filters">
          <SearchField search={search} range={range} category={category} />
          <PeriodPicker value={range} path="/agents" keep={{ tab: "skills", q: search, category }} />
          <LinkPicker label="Category" value={category} choices={categoryChoices} />
        </div>
      </div>
      <AddSkills categories={categories.filter((choice) => choice !== NO_CATEGORY)} hasUserFolder={userSkillsRoot() !== null} />
      {shown.length === 0
        ? <p className="quiet-line">{rows.length === 0 ? "No skills in any skill folder." : "No skill matches."}</p>
        : <SkillsTable groups={skillGroups(shown)} categories={categories} palette={await loadAgentColors()} />}
    </>
  );
}

// Finds skills by words of the name or the description; applies on Enter, the other choices stay.
function SearchField({ search, range, category }: { search: string; range: string; category: string }) {
  return (
    <form method="get" action="/agents" className="pbi-filter">
      <input type="hidden" name="tab" value="skills" />
      <input type="hidden" name="range" value={range} />
      <input type="hidden" name="category" value={category} />
      <input key={search} name="q" type="search" defaultValue={search} placeholder="Search skills" aria-label="Search skills" />
    </form>
  );
}
