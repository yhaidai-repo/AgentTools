"use client";

import { useState, type KeyboardEvent } from "react";
import type { SkillSummary } from "@agenttools/runtime/skills";
import { Dropdown } from "@/components/Dropdown";

// "Add a skill" with a search over names and descriptions (user, 2026-11-28: dozens of skills, no way to find one). The
// menu stays open while typing (the Dropdown's render-prop form); a pick, or Enter on the first match, adds and closes.
export function AddSkillMenu({ skills, onAdd }: { skills: SkillSummary[]; onAdd: (name: string) => void }) {
  function addAndClose(name: string, close: () => void): void {
    onAdd(name);
    close();
  }

  return (
    <Dropdown label="Add a skill" pill trigger={<span>Add a skill <span className="text-faint">{skills.length}</span></span>}>
      {(close) => <SkillSearchList skills={skills} onPick={(name) => addAndClose(name, close)} />}
    </Dropdown>
  );
}

function SkillSearchList({ skills, onPick }: { skills: SkillSummary[]; onPick: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const matches = skills.filter((skill) => matchesQuery(skill, query));

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Enter" && matches.length > 0) {
      event.preventDefault();
      onPick(matches[0].name);
    }
  }

  return (
    <>
      <div className="menu-search">
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onKeyDown} placeholder="Search skills" aria-label="Search skills" autoFocus />
      </div>
      {matches.map((skill) => (
        <button key={skill.name} type="button" className="menu-item" role="menuitem" onClick={() => onPick(skill.name)}>
          <span className="menu-text">{skill.name}<small>{skill.description}</small></span>
        </button>
      ))}
      {matches.length === 0 && <p className="menu-empty">No skill matches &ldquo;{query}&rdquo;.</p>}
    </>
  );
}

function matchesQuery(skill: SkillSummary, query: string): boolean {
  const sought = query.trim().toLowerCase();

  return sought === "" || `${skill.name} ${skill.description}`.toLowerCase().includes(sought);
}
