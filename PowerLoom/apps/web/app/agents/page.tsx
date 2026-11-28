import { activeProviderLimits, isPaused, providerAccountName, type AgentsGlobal } from "@agenttools/config";
import { LocalText } from "@powerloom/ui";
import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NoVault } from "@/components/NoVault";
import { RememberFilters } from "@/components/RememberFilters";
import { TimeUntil } from "@/components/TimeUntil";
import { getAgentConfig } from "@/lib/agentConfig";
import { currentVault } from "@/lib/currentVault";
import { rememberedParams } from "@/lib/rememberedFilters";
import { ClearLimitButton, PauseSwitch, ResumeButton } from "./AgentControls";
import { AGENTS_TABS, AgentsTabs, DEFAULT_AGENTS_TAB } from "./AgentsTabs";
import { OverviewTab } from "./OverviewTab";
import { RunsTab } from "./RunsTab";
import { SkillsTab } from "./SkillsTab";
import { ToolsTab } from "./ToolsTab";
import { GRID_REFRESH_MS } from "@/lib/gridRefresh";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | undefined>>;

// Three tabs (user decisions 2026-10-13 and 2026-10-18): Overview (the agents, their runs and costs), Runs (every run,
// once a page of its own) and Tools (what they read outside). Pausing every agent is the page head's switch.
export default async function AgentsPage({ searchParams }: { searchParams: SearchParams }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Agents" />;
  }

  const params = await rememberedParams("/agents", await searchParams);
  const tab = AGENTS_TABS.find((choice) => choice.key === params.tab)?.key ?? DEFAULT_AGENTS_TAB;
  const global = await getAgentConfig().getGlobal();
  const tabs = <AgentsTabs active={tab} />;

  return (
    <>
      <div className="page-head">
        <h1>Agents</h1>
        <AutoRefresh active intervalMs={GRID_REFRESH_MS} />
        <Link className="button page-action" href="/agents/new">New agent</Link>
        <PauseSwitch isPaused={isPaused(global)} />
      </div>
      <RememberFilters vault={vault} />
      <PauseBanner global={global} />
      {tab === "overview" && <OverviewTab vault={vault} params={params} tabs={tabs} paused={isPaused(global)} />}
      {tab === "runs" && <RunsTab vault={vault} params={params} tabs={tabs} />}
      {tab === "tools" && <ToolsTab vault={vault} params={params} tabs={tabs} />}
      {tab === "skills" && <SkillsTab vault={vault} params={params} tabs={tabs} />}
    </>
  );
}

// Paused by you, paused until a moment, or a provider's usage limit holding only its agents: an amber breathing note,
// never red text (user decision 2026-10-18). Resume clears all of them; a provider's Clear only its own hold.
function PauseBanner({ global }: { global: AgentsGlobal }) {
  const holds = Object.entries(activeProviderLimits(global));
  const until = global.pausedUntil ? new Date(global.pausedUntil) : null;

  return (
    <>
      {global.paused && <div className="pause-banner"><span className="dot warn" /><span className="banner-what"><b>All agents are paused.</b> Nothing new starts; runs already going finish.</span><ResumeButton /></div>}
      {!global.paused && until && until > new Date() && <div className="pause-banner"><span className="dot warn" /><span className="banner-what"><b>Agents are paused for now:</b> they start again <TimeUntil date={until} />.</span><ResumeButton /></div>}
      {holds.map(([provider, limit]) => (
        <div className="pause-banner" key={provider}>
          <span className="dot warn" />
          <span className="banner-what"><b><LocalText text={limit.reason} />.</b> Only the agents on the {limit.account ?? providerAccountName(provider)} wait, they start again <TimeUntil date={new Date(limit.until)} />; the others keep running.</span>
          <ClearLimitButton provider={provider} />
        </div>
      ))}
    </>
  );
}
