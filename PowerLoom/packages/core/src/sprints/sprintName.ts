// The last segment of the iteration path: ZZ6.4.1 → 26.4.1.
export function sprintName(iterationPath: string): string {
  return iterationPath.split("\\").at(-1) ?? iterationPath;
}
