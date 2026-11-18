import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MongoOperation } from "./models/MongoOperation";
import { DEFAULT_LIMITS, callProblem } from "./operationProblems";

const insert: MongoOperation = { op: "insertMany", collection: "orders", documents: [{ status: "open" }] };

function problemOf(operations: MongoOperation[], database = "app", limits = DEFAULT_LIMITS): string | null {
  return callProblem(database, operations, limits);
}

describe("a call that may run", () => {
  it("is every kind of operation with a filter that names something", () => {
    const operations: MongoOperation[] = [
      insert,
      { op: "updateMany", collection: "orders", filter: { status: "open" }, update: { $set: { status: "closed" } } },
      { op: "replaceOne", collection: "orders", filter: { _id: { $oid: "65f0c0ffee0c0ffee0c0ffee" } }, replacement: { status: "x" } },
      { op: "deleteMany", collection: "order_lines", filter: { order: "o-1" } },
    ];

    assert.equal(problemOf(operations), null);
  });
});

describe("the database", () => {
  it("is refused when it is the server's own or not a plain name", () => {
    assert.match(problemOf([insert], "admin") ?? "", /database of the server itself/);
    assert.match(problemOf([insert], "local") ?? "", /database of the server itself/);
    assert.match(problemOf([insert], "config") ?? "", /database of the server itself/);
    assert.match(problemOf([insert], "app.db") ?? "", /database name/);
    assert.match(problemOf([insert], "") ?? "", /database name/);
  });
});

describe("the size of a call", () => {
  it("refuses an empty list, too many operations and too many documents to insert", () => {
    const tooMany = Array.from({ length: 3 }, () => insert);
    const wide: MongoOperation = { op: "insertMany", collection: "orders", documents: [{ a: 1 }, { a: 2 }, { a: 3 }] };

    assert.match(problemOf([]) ?? "", /empty/);
    assert.match(problemOf(tooMany, "app", { maxOperations: 2, maxDocuments: 10 }) ?? "", /3 operations in one call; at most 2/);
    assert.match(problemOf([wide], "app", { maxOperations: 5, maxDocuments: 2 }) ?? "", /3 documents to insert in one call; at most 2/);
  });
});

describe("collection names", () => {
  it("refuse system collections and anything that is not a plain name", () => {
    for (const collection of ["system.users", "system.profile", "a$b", "", "has space", "$cmd", "a/b"]) {
      assert.match(problemOf([{ op: "insertMany", collection, documents: [{ a: 1 }] }]) ?? "", /collection name/, collection);
    }
  });

  it("accept dots, dashes and underscores inside the name", () => {
    assert.equal(problemOf([{ op: "insertMany", collection: "orders.archive-2026_a", documents: [{ a: 1 }] }]), null);
  });
});

describe("an empty filter", () => {
  it("is refused for update, replace and delete", () => {
    const empty = [
      { op: "updateMany", collection: "orders", filter: {}, update: { $set: { a: 1 } } },
      { op: "replaceOne", collection: "orders", filter: {}, replacement: { a: 1 } },
      { op: "deleteMany", collection: "orders", filter: {} },
    ] as MongoOperation[];

    for (const operation of empty) {
      assert.match(problemOf([operation]) ?? "", /empty filter/, operation.op);
    }
  });
});

describe("server-side JavaScript and writing stages", () => {
  const forbidden = ["$where", "$function", "$accumulator", "$out", "$merge"];

  it("are refused anywhere in a filter, however deep", () => {
    for (const operator of forbidden) {
      const filter = { $and: [{ a: 1 }, { $expr: { $and: [{ [operator]: {} }] } }] };

      assert.match(problemOf([{ op: "deleteMany", collection: "orders", filter }]) ?? "", new RegExp(`\\${operator} can't be used in the filter`), operator);
    }
  });

  it("are refused in an update and in a replacement", () => {
    assert.match(problemOf([{ op: "updateMany", collection: "orders", filter: { a: 1 }, update: { $set: { b: { $function: { body: "x" } } } } }]) ?? "", /\$function can't be used in the update/);
    assert.match(problemOf([{ op: "replaceOne", collection: "orders", filter: { a: 1 }, replacement: { b: { $where: "1" } } }]) ?? "", /\$where can't be used in the replacement/);
  });
});

describe("the shape of an update, a replacement and a document", () => {
  it("wants update operators in an update, never a document or a pipeline", () => {
    const shapes = [{ a: 1 }, {}, { $set: { a: 1 }, b: 2 }, [{ $set: { a: 1 } }]] as unknown as Record<string, unknown>[];

    for (const update of shapes) {
      assert.match(problemOf([{ op: "updateMany", collection: "orders", filter: { a: 1 }, update }]) ?? "", /must be update operators/);
    }
  });

  it("refuses a replacement or an inserted document with a field that starts with $", () => {
    assert.match(problemOf([{ op: "replaceOne", collection: "orders", filter: { a: 1 }, replacement: { $set: { a: 1 } } }]) ?? "", /starts with '\$'/);
    assert.match(problemOf([{ op: "insertMany", collection: "orders", documents: [{ $set: 1 }] }]) ?? "", /starts with '\$'/);
  });

  it("refuses an insert without documents and an operation that is not one of the four", () => {
    assert.match(problemOf([{ op: "insertMany", collection: "orders", documents: [] }]) ?? "", /no documents/);
    assert.match(problemOf([{ op: "dropCollection", collection: "orders" } as unknown as MongoOperation]) ?? "", /operation 1 is dropCollection/);
    assert.match(problemOf([{ op: "eval", collection: "orders" } as unknown as MongoOperation]) ?? "", /operation 1 is eval/);
  });

  it("names the operation that is wrong, by its place in the list", () => {
    const second: MongoOperation = { op: "deleteMany", collection: "orders", filter: {} };

    assert.match(problemOf([insert, second]) ?? "", /operation 2 \(deleteMany on orders\)/);
  });
});
