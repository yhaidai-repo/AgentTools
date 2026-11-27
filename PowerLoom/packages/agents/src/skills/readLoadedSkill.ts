import type { SkillInfo } from "@agenttools/runtime";
import type { Outcome } from "@powerloom/core";

/** A loaded skill's instructions, or the supporting file of it that `file` names: only what was preloaded is read. */
export function readLoadedSkill(skills: SkillInfo[], name: string, file?: string): Outcome<{ text: string }> {
  const skill = skills.find((entry) => entry.name === name);

  if (!skill) {
    return { ok: false, error: `Unknown skill "${name}". Available: ${skills.map((entry) => entry.name).join(", ") || "none"}.` };
  }

  return file === undefined ? { ok: true, value: { text: instructionsOf(skill) } } : supportingFileOf(skill, file);
}

function supportingFileOf(skill: SkillInfo, file: string): Outcome<{ text: string }> {
  const files = skill.supportingFiles ?? {};

  if (Object.hasOwn(files, file)) {
    return { ok: true, value: { text: files[file] } };
  }

  return { ok: false, error: `Supporting file "${file}" is unavailable for skill "${skill.name}". Available: ${Object.keys(files).join(", ") || "none"}. These are skill files, not vault notes.` };
}

function instructionsOf(skill: SkillInfo): string {
  return skill.body + supportingNote(skill) + missingNote(skill);
}

function supportingNote({ name, supportingFiles }: SkillInfo): string {
  const available = Object.keys(supportingFiles ?? {});

  return available.length ? `\n\nSupporting files: ${available.join(", ")}. Read them with skill_get(name: "${name}", file: "<listed filename>"); do not look them up as vault notes.` : "";
}

function missingNote({ unavailableSupportingFiles }: SkillInfo): string {
  return unavailableSupportingFiles?.length ? `\nUnavailable supporting files: ${unavailableSupportingFiles.join(", ")}. Report this gap instead of guessing other paths.` : "";
}
