import { isAdoActive, isGitHubActive, listVaultRepos, readAdoSettings, readDevHubSettings, readGitHubSettings, readLocalMongoSettings, readLocalSqlSettings, readReadAzureSettings, readReadSqlSettings, type LocalMongoSettings, type LocalSqlSettings, type ReadAzureSettings, type ReadSqlSettings, type RepoRow } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { SettingsMarks } from "@/lib/settingsPages";
import { loadAiProviders, type ProviderStatus } from "./aiProviders";
import { DATA_AZURE_KINDS, INTEGRATION_AZURE_KINDS, isAnyAzureKindOn } from "./azureKindPages";
import { mailboxHasProblem } from "./mailboxStatus";
import { loadMail } from "./mailSettings";

export interface MarkInputs {
  adoActive: boolean;
  gitHubActive: boolean;
  repos: RepoRow[];
  readSql: ReadSqlSettings;
  localSql: LocalSqlSettings;
  localMongo: LocalMongoSettings;
  readAzure: ReadAzureSettings;
  devHubOn: boolean;
  providers: ProviderStatus[] | null;
}

// Each header link's dot and count, read once in the layout; Sync pulses amber while a connected mailbox can't be read or gave up on mails.
export async function settingsMarks(db: PowerLoomDb, current: string): Promise<SettingsMarks> {
  const inputs = await readMarkInputs(db, current);
  const isQuiet = inputs.adoActive && ((await loadMail(current))?.mailboxes.some(mailboxHasProblem) ?? false);

  return marksOf(inputs, isQuiet);
}

async function readMarkInputs(db: PowerLoomDb, current: string): Promise<MarkInputs> {
  const ado = await readAdoSettings(db, current);
  const github = await readGitHubSettings(db, current);

  return {
    adoActive: isAdoActive(ado),
    gitHubActive: isGitHubActive(github),
    repos: await listVaultRepos(db, current),
    readSql: await readReadSqlSettings(db, current),
    localSql: await readLocalSqlSettings(db, current),
    localMongo: await readLocalMongoSettings(db, current),
    readAzure: await readReadAzureSettings(db, current),
    devHubOn: (await readDevHubSettings(db, current)).enabled,
    providers: await loadAiProviders(),
  };
}

export function marksOf(inputs: MarkInputs, isQuiet: boolean): SettingsMarks {
  const azureOn = isAnyAzureKindOn(inputs.readAzure, INTEGRATION_AZURE_KINDS);
  const dataOn = inputs.readSql.enabled || inputs.localSql.enabled || inputs.localMongo.enabled || isAnyAzureKindOn(inputs.readAzure, DATA_AZURE_KINDS);

  return {
    integrations: { dot: inputs.adoActive || inputs.gitHubActive || azureOn ? "ok" : "off" },
    sync: { dot: !inputs.adoActive && !inputs.gitHubActive ? "off" : isQuiet ? "warn" : "ok" },
    repos: { count: `${inputs.repos.filter((row) => !row.excluded).length}/${inputs.repos.length}` },
    data: { dot: dataOn ? "ok" : "off" },
    devhub: { dot: inputs.devHubOn ? "ok" : "off" },
    ai: { dot: inputs.providers?.some((provider) => provider.connected) ? "ok" : "warn" },
  };
}
