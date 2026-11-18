import type { MongoReader } from "@powerloom/mongo";
import type { MongoConnectionAnswer } from "./MongoConnectionAnswer";
import type { OutsideResource } from "../../models/OutsideResource";

// One server a Mongo tool may read, whichever list it comes from: a Read Azure account (read with its stored or fetched
// connection string) or a Local Mongo connection (its stored string, after the host check).
export interface MongoAccount {
  /** What the agent picks the server by. */
  target: string;
  /** How the tool's description names it. */
  label: string;
  /** What the data access log records for a call. */
  resource: OutsideResource;
  reader: MongoReader;
  /** The connection string to read with, or why the call can't run. */
  connect: () => Promise<MongoConnectionAnswer>;
}
