import type { Readiness } from "../../sqllocal/models/Readiness";
import type { SqlInstanceName } from "../../sqllocal/models/SqlInstanceName";
import { FakeDocker } from "../../sqllocal/testing/FakeDocker";
import type { MongoLocalConfig } from "../models/MongoLocalConfig";
import { MongoLocalService } from "../MongoLocalService";

export const TOKEN = "test-service-token";
export const INSTANCE: SqlInstanceName = { vault: "shop", name: "main" };
export const CONTAINER = "powerloom-mongo2-4-shop-main";

export interface MongoLocalFixture {
  docker: FakeDocker;
  service: MongoLocalService;
  config: MongoLocalConfig;
}

// Every mongosh call the module makes succeeds, unless a test sets the responder.
export function mongoLocalFixture(overrides: Partial<MongoLocalConfig> = {}, firstStart: Readiness = { attempts: 2, pauseMs: 0 }): MongoLocalFixture {
  const docker = new FakeDocker();
  const config: MongoLocalConfig = { token: TOKEN, image: "mongo-image:test", network: null, memoryMb: 1024, ownerPrefix: "", hostPortFirst: 27100, hostPortLast: 27103, ...overrides };
  const service = new MongoLocalService(docker.asDocker(), config, firstStart, { attempts: 2, pauseMs: 0 }, docker.ownHostname);

  return { docker, service, config };
}

/** A fixture whose instance is provisioned and running. */
export async function provisionedMongoFixture(): Promise<MongoLocalFixture> {
  const fixture = mongoLocalFixture();

  await fixture.service.provision(INSTANCE);

  return fixture;
}
