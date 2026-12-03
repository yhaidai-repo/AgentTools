export const TEST_CASES_FOLDER = "test-cases";

// A repo's folder under `test-cases/`: its test-case folder key (`repo.test_cases_folder`, the catalogue name when it has none), unsafe characters as the API writes it.
export function testCasesFolderOf(key: string): string {
  return `${TEST_CASES_FOLDER}/${folderNameOf(key)}`;
}

export function folderNameOf(key: string): string {
  return key.replaceAll(/[^A-Za-z0-9._-]+/g, "-");
}

// Files starting with `_` or `.` are no notes (`_ids` is the writers' lock).
export function isTestCaseNote(fileName: string): boolean {
  return fileName.toLowerCase().endsWith(".md") && !fileName.startsWith("_") && !fileName.startsWith(".");
}

export function featureOfPath(path: string): string {
  return (path.split("/").pop() ?? path).replace(/\.md$/i, "");
}

export function keyOfPath(path: string): string {
  const parts = path.split("/");

  return parts.length >= 3 ? parts[parts.length - 2] : "";
}

// Keys and folders compare without case, as a case-insensitive disk does.
export function sameKey(first: string, second: string): boolean {
  return folderNameOf(first).toLowerCase() === folderNameOf(second).toLowerCase();
}
