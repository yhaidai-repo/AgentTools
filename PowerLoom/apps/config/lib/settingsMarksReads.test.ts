import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "../../../packages/ui/src/testing/moduleLoader";

const READERS = ["readAdoSettings", "readGitHubSettings", "listVaultRepos", "readReadSqlSettings", "readLocalSqlSettings", "readLocalMongoSettings", "readReadAzureSettings", "readDevHubSettings"];

// Every page's layout reads these: they must all be on their way before the first answers, not asked one after the other.
test("asks every setting, the AI providers and the mailboxes at once", async () => {
  const started: string[] = [];
  const release: (() => void)[] = [];
  const slow = <T,>(name: string, value: T) => () => new Promise<T>((resolve) => { started.push(name); release.push(() => resolve(value)); });
  const core = Object.fromEntries(READERS.map((name) => [name, slow(name, name === "listVaultRepos" ? [] : { enabled: false, enabledKinds: {}, connections: [] })]));
  const { settingsMarks } = loadModule(new URL("./settingsMarks.ts", import.meta.url), {
    "@powerloom/core": { ...core, isAdoActive: () => false, isGitHubActive: () => false },
    "./aiProviders": { loadAiProviders: slow("loadAiProviders", []) },
    "./mailSettings": { loadMail: slow("loadMail", null) },
    "./azureKindPages": { DATA_AZURE_KINDS: [], INTEGRATION_AZURE_KINDS: [], isAnyAzureKindOn: () => false },
    "./mailboxStatus": { mailboxHasProblem: () => false },
  });

  const marks = settingsMarks({}, "demo");

  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(started.sort(), [...READERS, "loadAiProviders", "loadMail"].sort());

  release.forEach((done) => done());

  assert.equal((await marks).integrations?.dot, "off");
});
