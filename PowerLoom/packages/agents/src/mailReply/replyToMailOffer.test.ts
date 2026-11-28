import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { findAction } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { sessionAgentOf } from "../agentSessions/sessionAgent";
import { runToolsetOf } from "../toolset/catalog/everyTool";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { invokeRefusal } from "../userActions/invokeLimits";
import { REPLY_TO_MAIL_INTEGRATION } from "./replyToMailIntegration";

function withReplyToMail(agent: AgentDefinition, isOn: boolean): AgentDefinition {
  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, [REPLY_TO_MAIL_INTEGRATION]: isOn } } };
}

async function repliesOf(agent: AgentDefinition) {
  const toolset = await runToolsetOf(agent, "planning", { writers: [] });

  return toolset.offered.filter((tool) => tool.name === "mail_reply");
}

describe("mail_reply in a run's tools", () => {
  it("is given only to an agent with Reply to mail switched on, under the grant's name", async () => {
    const granted = await repliesOf(withReplyToMail(agentOf("planning"), true));

    assert.deepEqual(granted.map((tool) => [tool.source, tool.annotations]), [["Reply to mail", { destructive: true }]]);
    assert.deepEqual(await repliesOf(withReplyToMail(agentOf("planning"), false)), []);
  });

  it("takes only the reply's text in a run", async () => {
    const toolset = await runToolsetOf(withReplyToMail(agentOf("planning"), true), "planning", { writers: [] });
    const tool = toolset.tools("first message").find((candidate) => candidate.name === "mail_reply")!;

    assert.deepEqual(Object.keys(tool.input), ["text"]);
    assert.match(tool.description, /your task's mail/);
  });

  it("is off in every shipped agent", () => {
    assert.deepEqual(AGENT_DEFAULTS.filter((agent) => agent.capabilities.integrations?.[REPLY_TO_MAIL_INTEGRATION] === true).map((agent) => agent.id), []);
  });

  it("is never given to an agent session, whatever the worker's Config grants", async () => {
    const session = sessionAgentOf(withReplyToMail(agentOf("planning"), true));

    assert.deepEqual(await repliesOf(session), []);
  });
});

describe("mail.reply from a user action", () => {
  it("is refused, since it sends mail out of PowerLoom", () => {
    assert.equal(invokeRefusal(findAction("mail.reply")!, { taskId: "WT-7", text: "Thanks" }), 'A user action can\'t run "mail.reply": it sends mail out of PowerLoom.');
  });
});
