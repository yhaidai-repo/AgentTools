import type { MailReplyPort, MailReplyRequest } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { powerloomFailure } from "./powerloomFailure";
import { LONG_REQUEST_TIMEOUT_MS } from "./serviceToken";

export function mailReplyPort(powerloom: PowerLoomClient): MailReplyPort {
  return {
    async sendMailReply(request) {
      const { data, error, response } = await powerloom.POST("/api/mail/replies", callOf(request));

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
    async proposeMailReply(request) {
      const { data, error, response } = await powerloom.POST("/api/mail/replies/proposals", callOf(request));

      return data ? { ok: true, value: data } : powerloomFailure(error, response);
    },
  };
}

// Who asks travels in the actor header, as for the other calls PowerLoom checks the caller of.
function callOf({ actor, ...body }: MailReplyRequest) {
  return { params: { header: { "X-PowerLoom-Actor": actor } }, body, signal: AbortSignal.timeout(LONG_REQUEST_TIMEOUT_MS) };
}
