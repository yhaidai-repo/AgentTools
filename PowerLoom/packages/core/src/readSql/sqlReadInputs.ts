import { z } from "zod";

// The inputs the SQL readers share: one of the caller's connections, and which database of that connection's server
// when it isn't the connection's own.
export const sqlConnectionInput = z.string().trim().min(1).describe("The connection's name as Configuration → Data → Read SQL shows it");
export const sqlDatabaseInput = z.string().trim().min(1).optional().describe("Another database of the connection's server, e.g. App_Stage; leave out for the connection's own. sql_databases lists them.");
