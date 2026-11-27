import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { ElicitRequestFormParams, ElicitResult } from "@modelcontextprotocol/sdk/types.js";
import { effectNameOf, nobodyToAsk, type Action, type Outcome, type PersonApprover } from "@powerloom/core";
import { toolCallRequest } from "./toolCallRequest";

// A person may be away from the chat for a while; the SDK would give the question one minute.
const ANSWER_WAIT_MILLISECONDS = 5 * 60_000;
const RUN = "Run";
const CANCEL = "Cancel";

/** Asks a chat's person through an MCP elicitation, where the client can show one. */
export function elicitationApprover(server: Server): PersonApprover {
  return {
    async askToRun(action) {
      if (!server.getClientCapabilities()?.elicitation?.form) {
        return { ok: false, error: nobodyToAsk(action.name) };
      }

      return answerOf(server, action);
    },
  };
}

async function answerOf(server: Server, action: Action<unknown, unknown>): Promise<Outcome<void>> {
  try {
    const answer = await server.elicitInput(questionOf(action), { relatedRequestId: toolCallRequest.getStore(), timeout: ANSWER_WAIT_MILLISECONDS });

    return isRun(answer) ? { ok: true, value: undefined } : { ok: false, error: `${action.name} didn't run: you didn't choose ${RUN}.` };
  } catch (error) {
    return { ok: false, error: `${action.name} didn't run: asking you failed (${error instanceof Error ? error.message : String(error)}).` };
  }
}

function questionOf(action: Action<unknown, unknown>): ElicitRequestFormParams {
  return {
    message: [`Run the action "${action.name}"? ${action.description}`, ...declarationLines(action)].join("\n"),
    requestedSchema: { type: "object", properties: { decision: { type: "string", title: "Run it?", enum: [RUN, CANCEL] } }, required: ["decision"] },
  };
}

function declarationLines(action: Action<unknown, unknown>): string[] {
  const { reads = [], writes = [], hosts = [], secrets = [] } = action.declares ?? {};
  const listed = (names: string[]) => (names.length > 0 ? names.join(", ") : "none");

  return [`Effect: ${effectNameOf(action)}`, `Reads: ${listed(reads)}`, `Writes: ${listed(writes)}`, `Hosts: ${listed(hosts)}`, `Secrets: ${listed(secrets)}`];
}

function isRun({ action, content }: ElicitResult): boolean {
  return action === "accept" && content?.decision === RUN;
}
