import type { DeleteManyOperation } from "./DeleteManyOperation";
import type { InsertManyOperation } from "./InsertManyOperation";
import type { ReplaceOneOperation } from "./ReplaceOneOperation";
import type { UpdateManyOperation } from "./UpdateManyOperation";

export type MongoOperation = InsertManyOperation | UpdateManyOperation | ReplaceOneOperation | DeleteManyOperation;
