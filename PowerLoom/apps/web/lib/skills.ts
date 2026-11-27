import { listSkills, type SkillCatalog } from "@agenttools/runtime/skills";
import { isWritableSkillFolder, skillFoldersOf } from "@powerloom/core";
import type { SkillFolder } from "@/models/SkillFolder";
import type { SkillSource } from "@/models/SkillSource";
import { getDb } from "./db";

// PowerLoom's own skills, mounted from the repo.
const POWERLOOM_SKILLS_FOLDER = "/app/PowerLoom/skills";
const DEVHUB_SKILLS_FOLDER = "/app/DevHub/skills";

// The same folders, in the same order, as the agent-runner, so the choices match what runs can load.
export async function loadSkillCatalog(): Promise<SkillCatalog> {
  return listSkills(await skillFolderPaths());
}

// SKILL_FOLDERS with the user's root replaced by the folders Settings → Agents switches on (as every host resolves it).
export function skillFolderPaths(): Promise<string[]> {
  return skillFoldersOf(getDb(), baseSkillFolders(), userSkillsRoot());
}

// Where each folder lives on the host, so the user knows where to add a skill.
export async function skillFolders(): Promise<SkillFolder[]> {
  return (await skillFolderPaths()).map(skillFolderOf);
}

export function skillFolderOf(path: string): SkillFolder {
  const source = sourceOf(path);

  return { path, hostPath: hostPathOf(path, source), editable: isEditableSkillFolder(path), source, label: labelOf(path, source) };
}

export function isEditableSkillFolder(path: string): boolean {
  return isWritableSkillFolder(path, POWERLOOM_SKILLS_FOLDER, userSkillsRoot());
}

// Where the user's skills root (SKILLS_PATH on the PC) is mounted; null when this install has none.
export function userSkillsRoot(): string | null {
  return process.env.USER_SKILLS_ROOT?.trim() || null;
}

export function userSkillsHostRoot(): string {
  return process.env.SKILLS_PATH ?? "SKILLS_PATH in .env";
}

function baseSkillFolders(): string[] {
  return (process.env.SKILL_FOLDERS ?? "").split(":").filter(Boolean);
}

function sourceOf(path: string): SkillSource {
  const root = userSkillsRoot();

  if (path === POWERLOOM_SKILLS_FOLDER) {
    return "powerloom";
  }

  if (path === DEVHUB_SKILLS_FOLDER) {
    return "devhub";
  }

  return root !== null && (path === root || path.startsWith(`${root}/`)) ? "user" : "other";
}

function labelOf(path: string, source: SkillSource): string {
  const labels: Record<SkillSource, string> = { powerloom: "PowerLoom", devhub: "DevHub", user: "Your skills", other: path };
  const subfolder = source === "user" ? userSubfolder(path) : "";

  return subfolder ? `${labels.user} · ${subfolder}` : labels[source];
}

// The repo folders are under AGENTTOOLS_PATH (the AgentTools checkout on this PC), the user's under SKILLS_PATH.
function hostPathOf(path: string, source: SkillSource): string {
  const repo = process.env.AGENTTOOLS_PATH || "AGENTTOOLS_PATH in .env";
  const subfolder = userSubfolder(path);
  const hostPaths: Record<SkillSource, string> = {
    powerloom: `${repo}/PowerLoom/skills (PowerLoom's own skills, in the repo)`,
    devhub: `${repo}/DevHub/skills (DevHub tool skills, in the AgentTools repo)`,
    user: `${userSkillsHostRoot()}${subfolder ? `/${subfolder}` : ""} (your skills)`,
    other: path,
  };

  return hostPaths[source];
}

function userSubfolder(path: string): string {
  const root = userSkillsRoot();

  return root !== null && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : "";
}
