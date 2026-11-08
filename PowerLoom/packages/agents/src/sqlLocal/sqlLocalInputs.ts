import { z } from "zod";

// The service's names: lower case, digits and '-', so a container, its volumes and the Local SQL connection share one.
export const INSTANCE_NAME = /^[a-z0-9][a-z0-9-]{0,30}$/;

export const instanceInput = z.string().regex(INSTANCE_NAME, "lower-case letters, digits and '-', 1 to 31 characters, starting with a letter or digit").describe("The local SQL Server's name, e.g. dev (sql_local_list shows them)");

export const databaseInput = z.string().trim().min(1).describe("A database on that server, e.g. Shop");
