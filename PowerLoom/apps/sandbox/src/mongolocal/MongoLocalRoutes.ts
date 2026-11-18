import type { IncomingMessage, ServerResponse } from "node:http";
import { BadRequest } from "../http/BadRequest";
import { readJson } from "../http/httpIo";
import type { SqlInstanceName } from "../sqllocal/models/SqlInstanceName";
import { refuse, succeed } from "../sqllocal/outcomes";
import { reply, send, sendError, type Reply } from "../sqllocal/routeReply";
import { validateInstance, validateVault } from "../sqllocal/sqlLocalNames";
import { provisionRequest } from "./mongoRequestBodies";
import type { MongoLocalService } from "./MongoLocalService";

interface RouteCall {
  request: IncomingMessage;
  parts: string[];
  url: URL;
}

type RouteHandler = (call: RouteCall) => Promise<Reply>;

// The routes under /mongo-local, in the contract's shapes: JSON in and out, errors as {error}.
//   POST   /mongo-local                          provision
//   GET    /mongo-local?vault=                   list
//   GET    /mongo-local/hosts                    the running containers' names and addresses that may be trusted as hosts
//   GET    /mongo-local/{vault}/{name}           connection
//   DELETE /mongo-local/{vault}/{name}?volume=   remove (the data volume only with volume=true)
//   POST   /mongo-local/{vault}/{name}/start     start a stopped server
//   POST   /mongo-local/{vault}/{name}/stop      stop a running one
export class MongoLocalRoutes {
  private readonly table: Record<string, RouteHandler>;

  constructor(private readonly service: MongoLocalService) {
    this.table = {
      "POST /": (call) => this.provision(call),
      "GET /": (call) => this.list(call),
      "GET /hosts": async () => reply(200, succeed(await this.service.provisionedHosts())),
      "GET /{instance}": (call) => this.onInstance(call, async (instance) => reply(200, await this.service.connection(instance))),
      "DELETE /{instance}": (call) => this.onInstance(call, async (instance) => reply(204, await this.service.remove(instance, call.url.searchParams.get("volume") === "true"))),
      "POST /{instance}/start": (call) => this.onInstance(call, async (instance) => reply(200, await this.service.setRunning(instance, true))),
      "POST /{instance}/stop": (call) => this.onInstance(call, async (instance) => reply(200, await this.service.setRunning(instance, false))),
    };
  }

  async handle(request: IncomingMessage, response: ServerResponse, parts: string[], url: URL): Promise<void> {
    try {
      send(response, await this.answer({ request, parts, url }));
    } catch (error) {
      if (!(error instanceof BadRequest || error instanceof SyntaxError)) {
        throw error;
      }

      sendError(response, 400, error.message);
    }
  }

  private answer(call: RouteCall): Promise<Reply> {
    const handler = this.table[`${call.request.method} ${shapeOf(call.parts)}`];

    return handler ? handler(call) : Promise.resolve(reply(200, refuse(404, `No route ${call.request.method} ${call.url.pathname}`)));
  }

  private async provision(call: RouteCall): Promise<Reply> {
    const parsed = provisionRequest(await readJson(call.request));

    return parsed.ok ? reply(201, await this.service.provision(parsed.value.instance, parsed.value.memoryMb, parsed.value.port)) : reply(201, parsed);
  }

  private async list(call: RouteCall): Promise<Reply> {
    const vault = call.url.searchParams.get("vault") ?? "";
    const valid = vault === "" ? succeed(vault) : validateVault(vault);

    return valid.ok ? reply(200, succeed(await this.service.list(vault))) : reply(200, valid);
  }

  private async onInstance(call: RouteCall, work: (instance: SqlInstanceName) => Promise<Reply>): Promise<Reply> {
    const instance = validateInstance(call.parts[1], call.parts[2]);

    return instance.ok ? work(instance.value) : reply(200, instance);
  }
}

// The path's shape: the instance's vault and name are the 2nd and 3rd parts; an action the 4th.
function shapeOf(parts: string[]): string {
  const shapes: Record<number, string> = { 1: "/", 2: parts[1] === "hosts" ? "/hosts" : "", 3: "/{instance}", 4: `/{instance}/${parts[3]}` };

  return shapes[parts.length] ?? "";
}
