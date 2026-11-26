"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { FLOW_WORKER_MODES } from "@powerloom/core/src/models/FlowWorkerMode";
import { DEFAULT_MAX_CALLS, DEFAULT_WORKER_MODE, MODE_LABELS, MOST_MAX_CALLS, maxCallsInputOf } from "@/lib/callSettings";
import type { CallSettings } from "@/models/CallSettings";
import { ChoiceSwitch } from "./ChoiceSwitch";

const MAX_CALLS_TITLE = "Max calls to this agent. Live: messages in one run of the entry, the start and follow-ups included. Task: tasks in one flow execution";
const MODE_TITLE = "Live: the entry talks to the agent in a live session. Task: the agent runs a task while the entry goes on";

interface CallSettingsPanelProps {
  settings: CallSettings;
  /** The changed limit alone; undefined takes it back to its default. */
  onChange(changes: CallSettings): void;
}

// The limits of a selected call of an orchestrated flow, over its connection. Its clicks stop here: React would carry them
// on to the connection, whose click is the canvas's.
export function CallSettingsPanel({ settings, onChange }: CallSettingsPanelProps) {
  return (
    <div className="call-settings nowheel" role="group" aria-label="Call limits" onClick={(event: MouseEvent) => event.stopPropagation()}>
      <MaxCallsField maxCalls={settings.maxCalls} onChange={(maxCalls) => onChange({ maxCalls })} />
      <ChoiceSwitch label="Call mode" title={MODE_TITLE} choices={FLOW_WORKER_MODES} labels={MODE_LABELS} current={settings.mode ?? DEFAULT_WORKER_MODE} onChoose={(mode) => onChange({ mode })} />
    </div>
  );
}

// A valid limit is kept as it is typed and a blank field takes the default; anything else is marked and not kept, and the
// field takes the kept limit back when it loses focus.
function MaxCallsField({ maxCalls, onChange }: { maxCalls: number | undefined; onChange(maxCalls: number | undefined): void }) {
  const kept = maxCalls === undefined ? "" : String(maxCalls);
  const [text, setText] = useState(kept);
  const { invalid } = maxCallsInputOf(text);

  useEffect(() => setText(kept), [kept]);

  const change = (typed: string) => {
    setText(typed);

    const input = maxCallsInputOf(typed);

    if (!input.invalid) {
      onChange(input.maxCalls);
    }
  };

  return (
    <label className={`call-max${invalid ? " invalid" : ""}`} title={MAX_CALLS_TITLE}>
      <span aria-hidden="true">Max</span>
      <input type="number" min={1} max={MOST_MAX_CALLS} step={1} value={text} placeholder={String(DEFAULT_MAX_CALLS)} onChange={(event) => change(event.target.value)} onBlur={() => setText(kept)} aria-label="Max calls" aria-invalid={invalid} />
    </label>
  );
}
