import type { AgentDefinition, AgentOptionSpec } from "@agenttools/config";

// One row per option the agent's code declares: its label and range with the description under it, the number on the
// right; there are no free-form options to add.
export function OptionsFields({ agent }: { agent: AgentDefinition }) {
  if (agent.optionSpecs.length === 0) {
    return null;
  }

  return (
    <section id="options" className="panel config-section">
      <h3>Options</h3>
      {agent.optionSpecs.map((spec) => (
        <label key={spec.key} className="option-row">
          <span className="option-text">{spec.label}<small>{rangeText(spec)}{spec.description}</small></span>
          <OptionInput spec={spec} value={valueOf(agent, spec.key, spec.default ?? spec.min)} />
        </label>
      ))}
    </section>
  );
}

// An option with choices is a list of their labels; the form still posts the chosen number.
function OptionInput({ spec, value }: { spec: AgentOptionSpec; value: number }) {
  if (spec.choices) {
    return (
      <select name={`option:${spec.key}`} defaultValue={String(value)}>
        {spec.choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    );
  }

  return <input name={`option:${spec.key}`} type="number" min={spec.min} max={spec.max} step={spec.step ?? 1} defaultValue={value} required />;
}

function rangeText(spec: AgentOptionSpec): string {
  return spec.choices ? "" : `${spec.min}–${spec.max} · `;
}

// An option the definition doesn't hold yet (a spec added after the agent was saved, or an agent copied from one without
// it) shows the value the code uses (the range's minimum when the spec names none): an empty required field would block the whole form silently.
function valueOf(agent: AgentDefinition, key: string, fallback: number): number {
  const value = agent.options[key];

  return typeof value === "number" ? value : fallback;
}
