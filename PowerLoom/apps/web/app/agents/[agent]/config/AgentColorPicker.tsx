"use client";

import { Dropdown, NEUTRAL_HEX, SERIES_HEX, isHardToRead, randomAgentColor } from "@powerloom/ui";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { saveAgentColorAction } from "../../configActions";

interface AgentColorPickerProps {
  agentId: string;
  /** The colour chosen for the agent (`#rrggbb`); undefined = Auto. */
  chosen: string | undefined;
  /** The colour it is drawn in while none is chosen: its slot's palette hue; null past the palette. */
  shown: string | null;
  /** The colours the other agents are drawn in: Random keeps its hue away from them. */
  taken: string[];
}

// An agent's colour (user request 2026-11-08), opened from the dot before its name (one dot, user decision 2026-11-14): the
// native colour input, the palette's twelve hues, Random, Auto and, after a change, Undo. Each choice is saved at once
// (agent.update).
export function AgentColorPicker(props: AgentColorPickerProps) {
  const dot = <span className="agent-dot big" title="Agent colour" style={{ background: props.chosen ?? props.shown ?? NEUTRAL_HEX }} />;

  return (
    <Dropdown label="Agent colour" chevron={false} trigger={dot}>
      {() => <ColorPanel {...props} />}
    </Dropdown>
  );
}

// The colour input saves when its picker closes, not on every step of the drag. Undo puts back the colour the agent had
// when the panel opened (a chosen one, or Auto), and shows only after a change in this opening.
function ColorPanel({ agentId, chosen, shown, taken }: AgentColorPickerProps) {
  const autoHex = shown ?? NEUTRAL_HEX;
  const [draft, setDraft] = useState(chosen ?? autoHex);
  const [opening] = useState<string | null>(() => chosen ?? null);
  const [isChanged, setIsChanged] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [, startSaving] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const saveAs = (color: string | null, changed: boolean) => startSaving(async () => {
    setProblem(await saveColor(agentId, color));
    setIsChanged(changed);
  });
  const save = (color: string | null) => saveAs(color, true);
  const undo = () => saveAs(opening, false);
  const saveInput = useEffectEvent(() => save(input.current?.value ?? autoHex));

  useEffect(() => {
    setDraft(chosen ?? autoHex);
  }, [chosen, autoHex]);

  useEffect(() => listenForPickerClose(input.current, () => saveInput()), []);

  const isHandPicked = chosen !== undefined || draft !== autoHex;

  return (
    <div className="color-panel">
      <input ref={input} type="color" value={draft} onChange={(event) => setDraft(event.target.value)} aria-label="Pick a colour" />
      {SERIES_HEX.map((hex) => <button key={hex} type="button" className={`color-preset${chosen?.toLowerCase() === hex ? " on" : ""}`} style={{ background: hex }} title={hex} aria-label={`Use ${hex}`} onClick={() => save(hex)} />)}
      <div className="pill-switch">
        <button type="button" onClick={() => save(randomAgentColor(taken))} title="A random colour that reads on the dark theme, away from the other agents' hues">🎲 Random</button>
        <button type="button" className={isHandPicked ? undefined : "on"} onClick={() => save(null)} title="The colour of its place in the agent list">Auto</button>
        {isChanged && <button type="button" onClick={undo} title="Back to the colour it had when this opened">Undo</button>}
      </div>
      {isHandPicked && isHardToRead(draft) && <span className="color-hint">Hard to read on the dark theme</span>}
      {problem && <span className="text-error">{problem}</span>}
    </div>
  );
}

async function saveColor(agentId: string, color: string | null): Promise<string | null> {
  const result = await saveAgentColorAction(agentId, color);

  return result.ok ? null : result.message;
}

// The input's `change` event: it fires when the picker is closed, where React's onChange fires on every step.
function listenForPickerClose(input: HTMLInputElement | null, onClose: () => void): () => void {
  input?.addEventListener("change", onClose);

  return () => input?.removeEventListener("change", onClose);
}
