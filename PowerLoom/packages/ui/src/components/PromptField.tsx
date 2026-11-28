"use client";

import { useState, type ReactNode } from "react";
import { LocalTime } from "./LocalTime";
import type { PromptFile } from "@powerloom/core";

export interface PromptVersion {
  version: number;
  text: string;
  createdAt: Date;
}

interface PromptFieldProps {
  /** The stored prompt; empty when the agent runs on its prompt file. */
  stored: string;
  storedVersion: number;
  file: PromptFile | null;
  versions: PromptVersion[];
  /** The section's title; the shared framework uses this field too (Settings → Agents). */
  title?: string;
  /** Under the editor, e.g. where `{{framework}}` comes from. */
  hint?: ReactNode;
  /** The last row inside the section, e.g. a form's Save, so it stays in the box. */
  footer?: ReactNode;
}

// The agent's instructions, always visible and editable (user decision 2026-10-23): the stored prompt when there is one,
// else the prompt file shipped with the code. Saving an edit makes a new version; the earlier ones can be restored, and
// saving the file's text again puts the agent back on the file.
export function PromptField({ stored, storedVersion, file, versions, title = "Prompt", hint, footer }: PromptFieldProps) {
  const current = stored || file?.text || "";
  const [text, setText] = useState(current);
  const source = stored ? `your version ${storedVersion}` : file ? `code version ${file.version}` : "";

  return (
    <section className="panel config-section">
      <h2>{title} {source && <small className="muted">{source}</small>}</h2>
      <label className="field">
        <span>Instructions</span>
        <textarea name="prompt" rows={18} value={text} onChange={(event) => setText(event.target.value)} spellCheck={false} />
      </label>
      {hint && <p className="field-hint">{hint}</p>}
      {file && stored && <p className="field-hint"><button type="button" className="link" onClick={() => setText(file.text)}>Back to the code&apos;s prompt ({file.version})</button></p>}
      {versions.length > 0 && (
        <details className="prompt-versions">
          <summary>Earlier versions ({versions.length})</summary>
          <ul>
            {versions.map((version) => (
              <li key={version.version}>
                <details>
                  <summary>Your version {version.version} · <LocalTime date={version.createdAt} />{version.version === storedVersion && stored ? " · current" : ""}</summary>
                  <pre>{version.text}</pre>
                  <button type="button" className="secondary small" onClick={() => setText(version.text)}>Put into the editor</button>
                </details>
              </li>
            ))}
          </ul>
        </details>
      )}
      {footer}
    </section>
  );
}
