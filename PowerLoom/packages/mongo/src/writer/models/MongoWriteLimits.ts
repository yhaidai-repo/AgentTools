// What one call of the writer may cost: the operations in the list and the documents it inserts, changes or removes.
export interface MongoWriteLimits {
  maxOperations: number;
  maxDocuments: number;
}
