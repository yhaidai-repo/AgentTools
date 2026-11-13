import assert from "node:assert/strict";
import { it } from "node:test";
import type { BacklogGroup } from "../models/BacklogGroup";
import type { BacklogRow } from "../models/BacklogRow";
import { descendantRows, groupBacklogRows, groupChangedAt } from "./backlogGroups";
import { listBacklogRows } from "./backlogList";

function row(adoId: number, parentId: number | null, day: number, status = "new"): BacklogRow {
  return { adoId, parentId, title: `Item ${adoId}`, priority: null, pipelineStatus: status, changedAt: new Date(2026, 10, day) } as BacklogRow;
}

function shape(groups: BacklogGroup[]): unknown[] {
  return groups.map((group) => [group.parent.adoId, group.parentMatches, shape(group.children)]);
}

const all = () => true;

it("nests a child of a child under its parent, to any depth", () => {
  const rows = [row(1, null, 1), row(2, 1, 2), row(3, 2, 3), row(4, 3, 4)];

  const groups = groupBacklogRows(rows, all);

  assert.deepEqual(shape(groups), [[1, true, [[2, true, [[3, true, [[4, true, []]]]]]]]]);
});

it("shows the ancestors of a matching grandchild as context and leaves out the siblings that don't match", () => {
  const rows = [row(1, null, 1, "done"), row(2, 1, 2, "done"), row(3, 2, 3, "ready-for-dev"), row(5, 2, 5, "done"), row(6, 1, 6, "done")];

  const groups = groupBacklogRows(rows, (candidate) => candidate.pipelineStatus === "ready-for-dev");

  assert.deepEqual(shape(groups), [[1, false, [[2, false, [[3, true, []]]]]]]);
});

it("sorts groups and children by their latest change, a deep descendant's change included", () => {
  const rows = [row(1, null, 10), row(2, null, 5), row(3, 2, 6), row(4, 3, 20), row(7, 2, 8)];

  const groups = groupBacklogRows(rows, all);

  assert.deepEqual(shape(groups), [[2, true, [[3, true, [[4, true, []]]], [7, true, []]]], [1, true, []]]);
  assert.equal(groupChangedAt(groups[0]).getDate(), 20);
});

it("lets a row whose parent isn't listed stand on its own", () => {
  const rows = [row(3, 2, 3), row(4, 3, 4)];

  const groups = groupBacklogRows(rows, all);

  assert.deepEqual(shape(groups), [[3, true, [[4, true, []]]]]);
});

it("lists every descendant depth first in the order shown", () => {
  const rows = [row(1, null, 1), row(2, 1, 3), row(3, 2, 2), row(4, 1, 4)];

  const [group] = groupBacklogRows(rows, all);

  assert.deepEqual(descendantRows(group).map((descendant) => descendant.adoId), [4, 2, 3]);
});

it("groups a chain of 2,000 rows in a line, each group with its descendants and latest change", () => {
  const rows = Array.from({ length: 2000 }, (_, index) => row(index + 1, index === 0 ? null : index, 1 + (index % 28)));

  const [top] = groupBacklogRows(rows, all);
  const deepest = descendantRows(top).at(-1);

  assert.equal(top.parent.adoId, 1);
  assert.equal(descendantRows(top).length, 1999);
  assert.deepEqual(descendantRows(top).slice(0, 3).map((descendant) => descendant.adoId), [2, 3, 4]);
  assert.equal(deepest?.adoId, 2000);
  assert.equal(descendantRows(top.children[0]).length, 1998);
  assert.equal(groupChangedAt(top).getDate(), 28);
});

it("answers pbi.list with the matching rows of every depth, context ancestors left out", () => {
  const rows = [row(1, null, 1, "done"), row(2, 1, 2, "done"), row(3, 2, 3, "ready-for-dev"), row(4, 3, 4, "ready-for-dev")];

  const listed = listBacklogRows(rows, { status: "ready-for-dev" });

  assert.deepEqual(listed.map((listedRow) => listedRow.adoId), [3, 4]);
});
