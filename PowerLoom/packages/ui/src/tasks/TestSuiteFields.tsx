"use client";

import { useState } from "react";
import type { TestSuiteFormValues } from "@powerloom/core";
import { Field } from "../components/Field";
import type { TestSuiteChoice } from "../models/TestSuiteChoice";

interface TestSuiteFieldsProps {
  choices: TestSuiteChoice[];
  initial: TestSuiteFormValues;
  problem?: string;
  onModeChange: (mode: TestSuiteFormValues["mode"]) => void;
}

const MODES = [
  { value: "", label: "None" },
  { value: "build", label: "Build: plan, run and save cases" },
  { value: "regression", label: "Regression: replay the saved cases" },
] as const;

// A test task's suite (user decision 2026-12-03): a regression replays the Active cases of the ticked features, a build run plans
// and saves cases for what is under test, checked against the notes of its features. Starting a regression is its OK.
export function TestSuiteFields({ choices, initial, problem, onModeChange }: TestSuiteFieldsProps) {
  const [mode, setMode] = useState(initial.mode);
  const [repo, setRepo] = useState(initial.repo || choices[0]?.repo || "");
  const features = featuresOf(choices, repo, initial);

  function changeMode(next: TestSuiteFormValues["mode"]) {
    setMode(next);
    onModeChange(next);
  }

  return (
    <fieldset className="panel">
      <legend>Test suite</legend>
      <label className="field">Use<select name="suiteMode" value={mode} onChange={(event) => changeMode(event.target.value as TestSuiteFormValues["mode"])}>{MODES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      {mode !== "" && (
        <>
          <label className="field">Repo<select name="suiteRepo" value={repo} onChange={(event) => setRepo(event.target.value)}>{choices.map((choice) => <option key={choice.repo} value={choice.repo}>{choice.repo}</option>)}</select></label>
          <FeatureChoices key={repo} features={features} checked={initial.repo === repo ? initial.features : []} hint={mode === "build" ? "the run names new ones itself" : undefined} problem={problem} />
          {mode === "build" && <BuildFields initial={initial} />}
        </>
      )}
    </fieldset>
  );
}

function FeatureChoices({ features, checked, hint, problem }: { features: string[]; checked: string[]; hint?: string; problem?: string }) {
  return (
    <div className="field">
      <span>Features{hint && <small>{hint}</small>}</span>
      {features.length === 0 && <p className="hint">This repo has no saved features yet.</p>}
      <div className="repo-chips">
        {features.map((name) => (
          <label key={name} className="repo-check">
            <input type="checkbox" name="suiteFeatures" value={name} defaultChecked={checked.includes(name)} />
            <span>{name}</span>
          </label>
        ))}
      </div>
      {problem && <span className="field-problem">{problem}</span>}
    </div>
  );
}

function BuildFields({ initial }: { initial: TestSuiteFormValues }) {
  return (
    <>
      <Field label="Feature notes" hint="criteria: one vault path per line, at most 5"><textarea name="suiteNotes" rows={3} defaultValue={initial.notes} placeholder="features/login.md" /></Field>
      <Field label="Build under test" hint="when no branch is named"><input name="suiteBuild" defaultValue={initial.build} placeholder="a commit or version" /></Field>
    </>
  );
}

// The repo's saved features, and a ticked one the repo no longer lists (a saved schedule keeps what it was given).
function featuresOf(choices: TestSuiteChoice[], repo: string, initial: TestSuiteFormValues): string[] {
  const known = choices.find((choice) => choice.repo === repo)?.features ?? [];
  const kept = initial.repo === repo ? initial.features.filter((name) => !known.includes(name)) : [];

  return [...known, ...kept];
}
