import { toolSourceLabel, type ToolConnectionCount, type ToolParameter } from "@powerloom/core";

// Under an opened tool: what gives it, what a caller gives it, and the connections it reached in the period.
export function ToolDetail({ source, parameters, connections }: { source: string; parameters: ToolParameter[] | null; connections: ToolConnectionCount[] }) {
  return (
    <div className="tool-detail">
      <p className="hint">Given by: {toolSourceLabel(source)}</p>
      <h4>Parameters</h4>
      <ParameterList parameters={parameters} />
      {connections.length > 0 && <ConnectionList connections={connections} />}
    </div>
  );
}

function ParameterList({ parameters }: { parameters: ToolParameter[] | null }) {
  if (parameters === null) {
    return <p className="hint">Parameters appear after the next run.</p>;
  }

  if (parameters.length === 0) {
    return <p className="hint">None.</p>;
  }

  return (
    <ul className="tool-params">
      {parameters.map((parameter) => (
        <li key={parameter.name}>
          <code className="param-name">{parameter.name}{parameter.required ? "" : "?"}</code>
          <code className="param-type">{parameter.type}</code>
          <span className="param-text">{parameter.description}</span>
        </li>
      ))}
    </ul>
  );
}

function ConnectionList({ connections }: { connections: ToolConnectionCount[] }) {
  return (
    <>
      <h4>Connections in the period</h4>
      <ul className="tool-params">
        {connections.map((connection) => (
          <li key={`${connection.kind}:${connection.resource}:${connection.target}`}>
            <code className="param-name">{connection.resource}</code>
            <code className="param-type">{connection.target}</code>
            <span className="param-text num">{connection.calls}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
