import { CHAT_HOLDER, DEFAULT_GLOBAL_SENSITIVE_TYPES, FRAMEWORK_ID, LOCKED_SENSITIVE_TYPE, SENSITIVE_TYPES, readBrowserSettings, readGlobalSensitiveTypes, readSensitiveSettings, readSkillFolderSetting, type SensitiveType } from "@powerloom/core";
import { appHref } from "@powerloom/ui";
import { BrowserForm } from "@/app/settings/BrowserForm";
import { FrameworkForm } from "@/app/settings/FrameworkForm";
import { GlobalAgentForm } from "@/app/settings/GlobalAgentForm";
import { CapacityCard } from "@/app/settings/OperationsCards";
import { SandboxForm } from "@/app/settings/SandboxForm";
import { SensitiveDataForm } from "@/app/settings/SensitiveDataForm";
import { SkillFoldersForm } from "@/app/settings/SkillFoldersForm";
import { WebSearchForm } from "@/app/settings/WebSearchForm";
import { getAgentConfig } from "@/lib/agentConfig";
import { managementUrl } from "@/lib/appUrls";
import { spendToday } from "@/lib/budgetUsage";
import { allowedVaultsOf, otherVaults } from "@/lib/chatVaultAccess";
import { currentVault, vaultChoice } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { readPromptFile } from "@/lib/promptFiles";
import { loadPromptVersions } from "@/lib/promptVersions";
import { loadImageOptions, loadSandbox } from "@/lib/sandboxSettings";
import { skillFolderChoices } from "@/lib/skillFolderChoices";
import { userSkillsHostRoot, userSkillsRoot } from "@/lib/userSkills";
import { loadWebSearch } from "@/lib/webSearch";
import { ChatVaultsForm } from "./ChatVaultsForm";

export const dynamic = "force-dynamic";

// The agents' shared settings: the daily budget and the shared framework their prompts pull in, then the tools they run with (moved here
// from Data): web search for the whole PowerLoom, and the selected vault's sandbox, browser and sensitive data.
export default async function AgentsPage() {
  const global = await getAgentConfig().getGlobal();
  const versions = await loadPromptVersions(FRAMEWORK_ID);
  const spend = await spendToday();
  const current = await currentVault();

  return (
    <>
      <GlobalAgentForm global={global} spentTodayUsd={spend.costUsd} estimatedRuns={spend.estimatedRuns} agentsUrl={appHref("management", managementUrl(), "/agents")} />
      <CapacityCard />
      <FrameworkForm
        stored={global.framework ?? ""}
        storedVersion={global.frameworkVersion ?? 0}
        file={await readPromptFile(FRAMEWORK_ID)}
        versions={versions.map((row) => ({ version: row.version, text: row.text, createdAt: row.createdAt }))}
        replacedAt={global.frameworkReplacedAt}
      />
      <WebSearchForm setting={await loadWebSearch()} />
      <SkillFoldersCard />
      {current && <VaultToolCards current={current} />}
      {current && <ChatVaultsCard current={current} />}
    </>
  );
}

// The folders of the user's skills root agents search, for the whole PowerLoom (user decision 2026-11-27).
async function SkillFoldersCard() {
  const root = userSkillsRoot();
  const choices = root ? await skillFolderChoices(root) : [];
  const setting = await readSkillFolderSetting(getDb());

  return <SkillFoldersForm hostRoot={root ? userSkillsHostRoot() : null} setting={setting} choices={choices} />;
}

// The selected vault's tool settings: the sandbox and the browser agents run in, and the data types hidden from the model.
async function VaultToolCards({ current }: { current: string }) {
  const db = getDb();

  return (
    <>
      <SandboxForm key={`sandbox-${current}`} setting={await loadSandbox(current)} images={loadImageOptions()} />
      <BrowserForm key={`browser-${current}`} settings={await readBrowserSettings(db, current)} />
      <SensitiveDataForm key={`sensitive-${current}`} settings={await readSensitiveSettings(db, current)} globalChoices={[...DEFAULT_GLOBAL_SENSITIVE_TYPES]} globalHidden={await readGlobalSensitiveTypes(db)} lockedType={LOCKED_SENSITIVE_TYPE} optionalTypes={vaultSensitiveTypes()} />
    </>
  );
}

// The other vaults the chats opened in the selected vault may also use (the Chat agent's vaultAccess for that vault).
async function ChatVaultsCard({ current }: { current: string }) {
  const chat = await getAgentConfig().get(CHAT_HOLDER);

  if (!chat) {
    return null;
  }

  const { vaults } = await vaultChoice();

  return <ChatVaultsForm key={`chat-vaults-${current}`} current={current} others={otherVaults(vaults, current)} allowed={allowedVaultsOf(chat, current, vaults)} />;
}

// What a vault adds on top of the PowerLoom-wide types (today phi).
function vaultSensitiveTypes(): SensitiveType[] {
  return SENSITIVE_TYPES.filter((type) => !(DEFAULT_GLOBAL_SENSITIVE_TYPES as readonly SensitiveType[]).includes(type));
}
