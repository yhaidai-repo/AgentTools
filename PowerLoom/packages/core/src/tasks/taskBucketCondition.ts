import { localItem } from "@powerloom/db";
import { sql, type SQL } from "drizzle-orm";
import type { TaskBucket } from "../models/TaskBucket";
import { OPEN_STATUSES } from "./items";
import { CANCELLED_STATUSES } from "./taskLooks";

// The rows taskBucket puts in the bucket, as a condition of the query.
export function taskBucketCondition(bucket: TaskBucket): SQL {
  const isHeld = sql`(${localItem.status} = 'open' and jsonb_array_length(${localItem.heldBy}) > 0)`;

  switch (bucket) {
    case "you":
      return sql`(${statusIn(OPEN_STATUSES)} and ${localItem.assignee} = 'human')`;
    case "held":
      return sql`(${statusIn(OPEN_STATUSES)} and ${localItem.assignee} <> 'human' and ${isHeld})`;
    case "open":
      return sql`(${statusIn(OPEN_STATUSES)} and ${localItem.assignee} <> 'human' and not ${isHeld})`;
    case "cancelled":
      return statusIn(CANCELLED_STATUSES);
    default:
      return sql`not (${statusIn(OPEN_STATUSES)} or ${statusIn(CANCELLED_STATUSES)})`;
  }
}

function statusIn(statuses: readonly string[]): SQL {
  return sql`${localItem.status}::text in (${sql.join(statuses.map((status) => sql`${status}`), sql`, `)})`;
}
