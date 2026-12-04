import type { ReadNote } from "../models/ReadNote";
import type { TestCaseFile } from "../models/TestCaseFile";
import { TEST_CASES_FOLDER, folderNameOf, isTestCaseNote, sameKey } from "./testCasePaths";
import { parseTestCaseFile } from "./testCaseRegister";

/** The names inside a vault folder (files and folders); empty when the folder is missing. */
export type ListFolder = (folder: string) => Promise<string[]>;

// The test cases notes of these repos, read straight from the vault: each key's folder under `test-cases/` (found without regard to case), its
// feature notes in file-name order, narrowed to `features` (slugs, also without regard to case) when given. A key without a folder adds nothing.
// `keys` are the repos' test-case folder keys, not catalogue names: resolve them first (`testCaseKeysOf`).
export async function readTestCaseFiles(read: ReadNote, list: ListFolder, keys: string[], features?: string[]): Promise<TestCaseFile[]> {
  const folders = await list(TEST_CASES_FOLDER);
  const wanted = features?.map((feature) => feature.trim().toLowerCase());
  const matched = distinctKeys(keys).flatMap((key) => folders.filter((folder) => sameKey(folder, key)));
  const files = await Promise.all(matched.map((folder) => readFolder(read, list, folder, wanted)));

  return files.flat();
}

/** Every repo folder under `test-cases/`, for a reader that has no repo to name. */
export async function listTestCaseFolders(list: ListFolder): Promise<string[]> {
  const entries = await list(TEST_CASES_FOLDER);

  return entries.filter((entry) => !entry.startsWith("_") && !entry.startsWith(".") && !entry.toLowerCase().endsWith(".md"));
}

function distinctKeys(keys: string[]): string[] {
  return [...new Map(keys.map((key) => [folderNameOf(key).toLowerCase(), key])).values()];
}

async function readFolder(read: ReadNote, list: ListFolder, folder: string, wanted: string[] | undefined): Promise<TestCaseFile[]> {
  const names = (await list(`${TEST_CASES_FOLDER}/${folder}`)).filter(isTestCaseNote).filter((name) => isWanted(name, wanted)).sort();
  const files = await Promise.all(names.map((name) => fileOf(read, `${TEST_CASES_FOLDER}/${folder}/${name}`)));

  return files.filter((file): file is TestCaseFile => file !== null);
}

function isWanted(name: string, wanted: string[] | undefined): boolean {
  return wanted === undefined || wanted.includes(name.replace(/\.md$/i, "").toLowerCase());
}

async function fileOf(read: ReadNote, path: string): Promise<TestCaseFile | null> {
  const text = await read(path);

  return text === null ? null : parseTestCaseFile(text, path);
}
