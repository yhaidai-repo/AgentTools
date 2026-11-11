import { z } from "zod";

// The service's names: lower case, digits and '-', so a container, its volumes and the Local SQL connection share one.
export const INSTANCE_NAME = /^[a-z0-9][a-z0-9-]{0,30}$/;

export const instanceInput = z.string().regex(INSTANCE_NAME, "lower-case letters, digits and '-', 1 to 31 characters, starting with a letter or digit").describe("The local SQL Server's name, e.g. dev (sql_local_list shows them)");

export const MIN_HOST_PORT = 1024;
export const MAX_HOST_PORT = 65535;

export const portInput = z.number().int().min(MIN_HOST_PORT).max(MAX_HOST_PORT).optional().describe("The port on this PC's loopback (127.0.0.1) to publish SQL Server on, 1024 to 65535. Leave it out to get the port the vault's Local SQL connection of that name remembers, or the first free one of PowerLoom's configured range");

export const databaseInput = z.string().trim().min(1).describe("A database on that server, e.g. Shop");
