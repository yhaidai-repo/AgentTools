import { ActionProcess } from "../ActionProcess";
import type { ActionHost } from "../models/ActionHost";
import type { ActionProcessOptions } from "../models/ActionProcessOptions";

// Accepts the named servers of this machine, which no action may declare outside the tests.
export class LocalHostsActionProcess extends ActionProcess {
  constructor(
    host: ActionHost,
    options: ActionProcessOptions,
    private readonly localHosts: string[],
  ) {
    super(host, options);
  }

  protected override problemWithHost(host: string): string | null {
    return this.localHosts.includes(host) ? null : super.problemWithHost(host);
  }
}
