import type { PowerLoomDb } from "@powerloom/db";
import type { ParsedRef } from "../models/ParsedRef";
import type { RefScope } from "../models/RefScope";
import type { TestCase } from "../models/TestCase";
import { diskReaders } from "../testSuite/diskReaders";
import { listTestCaseFolders, readTestCaseFiles } from "../testSuite/readTestCases";
import { lastResultText } from "../testSuite/renderTestCases";
import { testCaseKeyOfQualifier } from "../testSuite/testCaseKeys";
import { mountedVaultRoot } from "../vaultPage/vaultRoot";
import { readVaults } from "../vaults";

type FoundCase = { vault: string; testCase: TestCase };

// CASE-<n> (or <repo>/CASE-<n>): a saved test case in the docs vault's `test-cases/` notes. The qualifier is the repo's test-case folder key or its
// catalogue name. Ids are per repo, so a bare CASE-<n> that two repos have answers with both, to be read by `<repo>/CASE-<n>`; a caller in a vault
// reads that vault only.
export async function readCaseRef(db: PowerLoomDb, _backlogMount: string, ref: ParsedRef, scope: RefScope): Promise<string | null> {
  const vaults = scope.vault ? [scope.vault] : (await readVaults(db)).map((vault) => vault.name);
  const found = (await Promise.all(vaults.map((vault) => casesOfVault(db, vault, ref)))).flat();

  if (found.length === 0) {
    return null;
  }

  return found.length === 1 ? caseText(found[0]) : ambiguousText(found);
}

async function casesOfVault(db: PowerLoomDb, vault: string, ref: ParsedRef): Promise<FoundCase[]> {
  const root = await mountedVaultRoot(vault, db);

  if (!root.ok) {
    return [];
  }

  const { read, list } = diskReaders(root.value);
  const keys = ref.repo ? [await testCaseKeyOfQualifier(db, vault, ref.repo)] : await listTestCaseFolders(list);
  const files = await readTestCaseFiles(read, list, keys);

  return files.flatMap((file) => file.cases).filter((testCase) => testCase.number === Number(ref.id)).map((testCase) => ({ vault, testCase }));
}

function caseText({ vault, testCase }: FoundCase): string {
  const lines = [
    `# ${testCase.repo}/${testCase.id} (${testCase.feature}): ${testCase.title}`,
    `Status: ${testCase.status} · ${testCase.origin} · Created ${testCase.createdOn ?? "?"}${testCase.updatedOn ? ` · Updated ${testCase.updatedOn} (${testCase.updateReason})` : ""} · Last result: ${lastResultText(testCase)}`,
    `Note: ${vault}/${testCase.path}`,
    `Version: ${testCase.version}`,
    "",
    testCase.text,
  ];

  return lines.join("\n");
}

function ambiguousText(found: FoundCase[]): string {
  const lines = found.map(({ vault, testCase }) => `- ${testCase.repo}/${testCase.id} (${vault}, ${testCase.status}): ${testCase.title}`);

  return [`${found[0].testCase.id} is in more than one repo; read one with its repo, e.g. ${found[0].testCase.repo}/${found[0].testCase.id}:`, ...lines].join("\n");
}
