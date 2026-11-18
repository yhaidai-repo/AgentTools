import type { SqlLocalOutcome } from "../sqllocal/models/SqlLocalOutcome";
import { succeed } from "../sqllocal/outcomes";
import { optionalMemory, portWish, requiredText } from "../sqllocal/sqlRequestBodies";
import { validateInstance } from "../sqllocal/sqlLocalNames";
import type { MongoProvisionRequest } from "./models/MongoProvisionRequest";

type Body = Record<string, unknown>;

export function provisionRequest(body: Body): SqlLocalOutcome<MongoProvisionRequest> {
  const vault = requiredText(body, "vault");
  const name = requiredText(body, "name");
  const memoryMb = optionalMemory(body);
  const port = portWish(body);

  if (!vault.ok) {
    return vault;
  }

  if (!name.ok) {
    return name;
  }

  if (!memoryMb.ok) {
    return memoryMb;
  }

  if (!port.ok) {
    return port;
  }

  const instance = validateInstance(vault.value, name.value);

  return instance.ok ? succeed({ instance: instance.value, memoryMb: memoryMb.value, port: port.value }) : instance;
}
