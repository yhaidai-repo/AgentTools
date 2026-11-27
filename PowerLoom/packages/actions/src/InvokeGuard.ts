import type { InvokeMessage } from "@powerloom/action-sdk/protocol";
import type { ActionDeclares } from "@powerloom/core/src/models/ActionDeclares";
import type { ActionHost } from "./models/ActionHost";
import type { Redactor } from "./Redactor";
import type { ScriptLog } from "./ScriptLog";

export class InvokeGuard {
  private requested = 0;

  constructor(
    private readonly host: ActionHost,
    private readonly declares: ActionDeclares,
    private readonly redactor: Redactor,
    private readonly log: ScriptLog,
    private readonly maxInvokes: number,
  ) {}

  /** Why the request is refused, or null. Every request counts towards the limit, a refused one too. */
  refusalOf(request: InvokeMessage): string | null {
    this.requested++;

    return this.limitRefusal() ?? this.declarationRefusal(request.action) ?? this.secretRefusal(request);
  }

  private limitRefusal(): string | null {
    if (this.requested <= this.maxInvokes) {
      return null;
    }

    return `An action may ask for at most ${this.maxInvokes} built-in actions in one call.`;
  }

  private declarationRefusal(actionName: string): string | null {
    const effect = this.host.effectOf(actionName);

    if (effect === null) {
      return `There is no built-in action "${actionName}".`;
    }

    const list = effect === "read" ? "reads" : "writes";

    if (this.declares[list].includes(actionName)) {
      return null;
    }

    return `The manifest doesn't allow "${actionName}": a ${effect} action must be listed under "${list}".`;
  }

  // Refused rather than redacted, so PowerLoom's data never holds a secret or a mangled value.
  private secretRefusal({ action, input }: InvokeMessage): string | null {
    const redacted = this.redactor.redactedJson(input);

    if (redacted === null) {
      return null;
    }

    const refusal = `"${action}" wasn't run: its input holds a secret value.`;

    this.log.add(`${refusal} Input: ${redacted}`);

    return refusal;
  }
}
