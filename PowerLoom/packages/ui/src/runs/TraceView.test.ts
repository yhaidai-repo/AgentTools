import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StoredTraceEvent } from "@agenttools/usage";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TraceView } from "./TraceView";

function event(seq: number, type: string, payload: Record<string, unknown>): StoredTraceEvent {
  return { runId: "7", seq, at: new Date(Date.UTC(2026, 11, 1, 10, 0, seq)), type, payload };
}

function render(events: StoredTraceEvent[]): string {
  return renderToStaticMarkup(createElement(TraceView, { events }));
}

describe("TraceView", () => {
  it("draws no payload for lines that start closed, and one for lines that start open", () => {
    const markup = render([
      event(1, "tool_call", { name: "read_doc", callId: "c1", input: { path: "CLOSED-CALL-PAYLOAD.md" } }),
      event(2, "tool_result", { callId: "c1", isError: false, output: "CLOSED-RESULT-PAYLOAD" }),
      event(3, "text", { text: "CLOSED-TEXT-PAYLOAD" }),
      event(4, "tool_result", { callId: "c2", isError: true, output: "OPEN-ERROR-PAYLOAD" }),
    ]);

    assert.equal(markup.match(/<pre class="trace-payload">/g)?.length, 1);
    assert.match(markup, /OPEN-ERROR-PAYLOAD/);
    assert.doesNotMatch(markup, /CLOSED-CALL-PAYLOAD\.md[^<]*<\/pre>/);
    assert.doesNotMatch(markup, /<pre class="trace-payload">[^<]*CLOSED-(RESULT|TEXT)-PAYLOAD/);
  });

  it("still shows every line's summary", () => {
    const markup = render([event(1, "text", { text: "SUMMARY-OF-A-CLOSED-LINE" })]);

    assert.match(markup, /SUMMARY-OF-A-CLOSED-LINE/);
    assert.doesNotMatch(markup, /<pre/);
  });

  it("tells a trace without events apart", () => {
    assert.match(render([]), /No trace/);
  });
});
