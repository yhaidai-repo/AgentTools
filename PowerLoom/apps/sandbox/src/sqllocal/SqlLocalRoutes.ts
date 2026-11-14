import type { IncomingMessage, ServerResponse } from "node:http";
import { BadRequest } from "../http/BadRequest";
import { readJson, sendJson } from "../http/httpIo";
import type { SqlInstanceName } from "./models/SqlInstanceName";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { refuse, succeed } from "./outcomes";
import { backupRequest, provisionRequest, publishRequest, resetRequest, restoreRequest } from "./sqlRequestBodies";
import { validateDatabase } from "./sqlIdentifiers";
import { validateInstance, validateVault } from "./sqlLocalNames";
import type { SqlLocalService } from "./SqlLocalService";

interface RouteCall {
  request: IncomingMessage;
  parts: string[];
  url: URL;
}

interface Reply {
  /** The status of a success: 200, 201 or 204. */
  success: 200 | 201 | 204;
  outcome: SqlLocalOutcome<unknown>;
}

type RouteHandler = (call: RouteCall) => Promise<Reply>;

// The routes under /sql-local, in the contract's shapes: JSON in and out, errors as {error}.
//   POST   /sql-local                                provision
//   GET    /sql-local?vault=                         list
//   GET    /sql-local/hosts                          the running containers' names and addresses that may be trusted as hosts
//   GET    /sql-local/{vault}/{name}                 connection
//   DELETE /sql-local/{vault}/{name}?volumes=        remove
//   PUT    /sql-local/{vault}/{name}/load?database=  load a snapshot folder (the body is its tar)
//   POST   /sql-local/{vault}/{name}/backups         back up
//   GET    /sql-local/{vault}/{name}/backups         list backups
//   DELETE /sql-local/{vault}/{name}/backups/{id}    remove a backup
//   POST   /sql-local/{vault}/{name}/port            publish a loopback host port (recreates a container that has none)
//   POST   /sql-local/{vault}/{name}/restore         restore a backup or the template
//   POST   /sql-local/{vault}/{name}/reset           restore the template
export class SqlLocalRoutes {
  private readonly table: Record<string, RouteHandler>;

  constructor(private readonly service: SqlLocalService) {
    this.table = {
      "POST /": (call) => this.provision(call),
      "GET /": (call) => this.list(call),
      "GET /hosts": async () => reply(200, succeed(await this.service.provisionedHosts())),
      "GET /{instance}": (call) => this.onInstance(call, async (instance) => reply(200, await this.service.connection(instance))),
      "DELETE /{instance}": (call) => this.onInstance(call, async (instance) => reply(204, await this.service.remove(instance, call.url.searchParams.get("volumes") === "true"))),
      "POST /{instance}/port": (call) => this.publishPort(call),
      "PUT /{instance}/load": (call) => this.onInstance(call, (instance) => this.load(call, instance)),
      "POST /{instance}/backups": (call) => this.onInstance(call, (instance) => this.createBackup(call, instance)),
      "GET /{instance}/backups": (call) => this.onInstance(call, async (instance) => reply(200, await this.service.listBackups(instance))),
      "DELETE /{instance}/backups/{id}": (call) => this.onInstance(call, async (instance) => reply(204, await this.service.deleteBackup(instance, call.parts[4]))),
      "POST /{instance}/restore": (call) => this.onInstance(call, (instance) => this.restore(call, instance)),
      "POST /{instance}/reset": (call) => this.onInstance(call, (instance) => this.reset(call, instance)),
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

  private async publishPort(call: RouteCall): Promise<Reply> {
    const parsed = publishRequest(await readJson(call.request), call.parts[1], call.parts[2]);

    return parsed.ok ? reply(200, await this.service.publishPort(parsed.value.instance, parsed.value.port)) : reply(200, parsed);
  }

  private async list(call: RouteCall): Promise<Reply> {
    const vault = call.url.searchParams.get("vault") ?? "";
    const valid = vault === "" ? succeed(vault) : validateVault(vault);

    return valid.ok ? reply(200, succeed(await this.service.list(vault))) : reply(200, valid);
  }

  private async load(call: RouteCall, instance: SqlInstanceName): Promise<Reply> {
    const database = validateDatabase(call.url.searchParams.get("database") ?? "");

    return database.ok ? reply(200, await this.service.load(instance, database.value, call.request)) : reply(200, database);
  }

  private async createBackup(call: RouteCall, instance: SqlInstanceName): Promise<Reply> {
    const parsed = backupRequest(await readJson(call.request));

    return parsed.ok ? reply(201, await this.service.createBackup(instance, parsed.value)) : reply(201, parsed);
  }

  private async restore(call: RouteCall, instance: SqlInstanceName): Promise<Reply> {
    const parsed = restoreRequest(await readJson(call.request));

    return parsed.ok ? reply(200, await this.service.restore(instance, parsed.value)) : reply(200, parsed);
  }

  private async reset(call: RouteCall, instance: SqlInstanceName): Promise<Reply> {
    const database = resetRequest(await readJson(call.request));

    return database.ok ? reply(200, await this.service.reset(instance, database.value)) : reply(200, database);
  }

  private async onInstance(call: RouteCall, work: (instance: SqlInstanceName) => Promise<Reply>): Promise<Reply> {
    const instance = validateInstance(call.parts[1], call.parts[2]);

    return instance.ok ? work(instance.value) : reply(200, instance);
  }
}

// The path's shape: the instance's vault and name are the 2nd and 3rd parts; a backup's id the 5th.
function shapeOf(parts: string[]): string {
  const shapes: Record<number, string> = { 1: "/", 2: parts[1] === "hosts" ? "/hosts" : "", 3: "/{instance}", 4: `/{instance}/${parts[3]}`, 5: `/{instance}/${parts[3]}/{id}` };

  return shapes[parts.length] ?? "";
}

function reply(success: Reply["success"], outcome: SqlLocalOutcome<unknown>): Reply {
  return { success, outcome };
}

function send(response: ServerResponse, answer: Reply): void {
  if (!answer.outcome.ok) {
    sendError(response, answer.outcome.status, answer.outcome.reason);

    return;
  }

  if (answer.success === 204) {
    response.writeHead(204);
    response.end();

    return;
  }

  sendJson(response, answer.success, answer.outcome.value);
}

function sendError(response: ServerResponse, status: number, message: string): void {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ error: message }));
}
