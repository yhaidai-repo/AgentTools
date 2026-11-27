// Where the user's skills root (SKILLS_PATH on the PC) is mounted; null when this install has none.
export function userSkillsRoot(): string | null {
  return process.env.USER_SKILLS_ROOT?.trim() || null;
}

export function userSkillsHostRoot(): string {
  return process.env.SKILLS_PATH ?? "SKILLS_PATH in .env";
}
