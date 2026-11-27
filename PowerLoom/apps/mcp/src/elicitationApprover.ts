import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { ElicitRequestFormParams, ElicitResult } from "@modelcontextprotocol/sdk/types.js";
import { declarationLines } from "@powerloom/agents";
import type { Action, Outcome, PersonApprover, PersonsYes } from "@powerloom/core";
import { toolCallRequest } from "./toolCallRequest";

// A person may be away from the chat for a while; the SDK would give the question one minute.
const ANSWER_WAIT_MILLISECONDS = 5 * 60_000;
const RUN = "Run";
const CANCEL = "Cancel";
// A yes asked at the call is for that call alone: there is nothing kept to take.
const ASKED_AT_THE_CALL: PersonsYes = { take: async () => ({ ok: true, value: undefined }) };

/** Asks a chat's person through an MCP elicitation, where the client can show one; else the way `otherwise` asks. */
export function elicitationApprover(server: Server, otherwise: PersonApprover): PersonApprover {
  return {
    async askToRun(action, input) {
      if (!server.getClientCapabilities()?.elicitation?.form) {
        return otherwise.askToRun(action, input);
      }

      return answerOf(server, action);
    },
  };
}

async function answerOf(server: Server, action: Action<unknown, unknown>): Promise<Outcome<PersonsYes>> {
  try {
    const answer = await server.elicitInput(questionOf(action), { relatedRequestId: toolCallRequest.getStore(), timeout: ANSWER_WAIT_MILLISECONDS });

    return isRun(answer) ? { ok: true, value: ASKED_AT_THE_CALL } : { ok: false, error: `${action.name} didn't run: you didn't choose ${RUN}.` };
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

function isRun({ action, content }: ElicitResult): boolean {
  return action === "accept" && content?.decision === RUN;
}
