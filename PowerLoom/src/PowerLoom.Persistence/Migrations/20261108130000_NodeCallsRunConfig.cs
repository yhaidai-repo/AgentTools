using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PowerLoom.Persistence.Migrations;

// A flow node's calls are the run parameter of its tasks (user decision 2026-11-08; PowerLoom Flow item S): the run config
// loses `nextStep` and gains `mustHandOff`, the kinds of the node's required calls, and `createTasks` lists the node's
// required, then optional, calls and the kinds it may hand back to. Up recomputes both from the execution's stored
// definition for the engine's task of each node that is still open, and drops `nextStep` from every other open task's run
// config (the engine no longer creates the next task, so a task that waited for it now hands off itself). Closed tasks keep
// what they had; nothing reads it. Down puts `nextStep` back (flow when the task has required calls, else agent), takes
// the required calls out of `createTasks` and drops `mustHandOff`; an optional call that is also a required one is lost.
[DbContext(typeof(PowerLoomDbContext))]
[Migration("20261108130000_NodeCallsRunConfig")]
public sealed class NodeCallsRunConfig : Migration
{
    private const string OpenStatuses = "'open', 'in-progress', 'blocked', 'draft'";

    // Rank orders the kinds as FlowRunConfig.Of does: required calls, optional calls, then required predecessors (hand-back).
    // The calls are read in a CTE: an UPDATE's FROM items can't see the table being updated.
    private const string FlowTasksUp = $$"""
        WITH computed AS (
            SELECT item.id, calls.create_tasks, calls.must_hand_off
            FROM local_item AS item
            JOIN flow_execution AS execution ON execution.id = item.data ->> 'flowExecutionId'
            CROSS JOIN LATERAL (
            WITH nodes AS (
                SELECT node ->> 'id' AS id, node ->> 'kind' AS kind
                FROM jsonb_array_elements(execution.definition -> 'nodes') AS node
                WHERE node ->> 'type' = 'agent'),
            edges AS (
                SELECT edge ->> 'from' AS from_id, edge ->> 'to' AS to_id, edge ->> 'kind' AS edge_kind, ordinal
                FROM jsonb_array_elements(execution.definition -> 'edges') WITH ORDINALITY AS edges(edge, ordinal)),
            ranked AS (
                SELECT target.kind, CASE edges.edge_kind WHEN 'required' THEN 0 ELSE 1000000 END + edges.ordinal AS rank, edges.edge_kind = 'required' AS is_required
                FROM edges
                JOIN nodes AS source ON source.id = edges.from_id
                JOIN nodes AS target ON target.id = edges.to_id
                WHERE edges.from_id = item.data ->> 'flowNodeId'
                UNION ALL
                SELECT source.kind, 2000000 + edges.ordinal, false
                FROM edges
                JOIN nodes AS source ON source.id = edges.from_id
                JOIN nodes AS target ON target.id = edges.to_id
                WHERE edges.to_id = item.data ->> 'flowNodeId' AND edges.edge_kind = 'required')
            SELECT
                (SELECT COALESCE(jsonb_agg(firsts.kind ORDER BY firsts.rank), '[]'::jsonb) FROM (SELECT kind, min(rank) AS rank FROM ranked GROUP BY kind) AS firsts) AS create_tasks,
                (SELECT COALESCE(jsonb_agg(firsts.kind ORDER BY firsts.rank), '[]'::jsonb) FROM (SELECT kind, min(rank) AS rank FROM ranked WHERE is_required GROUP BY kind) AS firsts) AS must_hand_off
            ) AS calls
            WHERE item.data ->> 'key' = execution.id || ':' || (item.data ->> 'flowNodeId')
              AND jsonb_typeof(item.data -> 'runConfig') = 'object'
              AND item.status IN ({{OpenStatuses}}))
        UPDATE local_item AS target
        SET data = jsonb_set(
            target.data,
            '{runConfig}',
            ((target.data -> 'runConfig') - 'nextStep') || jsonb_build_object('createTasks', computed.create_tasks, 'mustHandOff', computed.must_hand_off))
        FROM computed
        WHERE target.id = computed.id;
        """;

    private const string OtherTasksUp = $$"""
        UPDATE local_item
        SET data = jsonb_set(data, '{runConfig}', (data -> 'runConfig') - 'nextStep')
        WHERE jsonb_typeof(data -> 'runConfig') = 'object'
          AND data -> 'runConfig' ->> 'nextStep' IS NOT NULL
          AND status IN ({{OpenStatuses}});
        """;

    private const string TasksDown = $$"""
        UPDATE local_item
        SET data = jsonb_set(
            data,
            '{runConfig}',
            ((data -> 'runConfig') - 'mustHandOff') || jsonb_build_object(
                'nextStep', CASE WHEN jsonb_array_length(data -> 'runConfig' -> 'mustHandOff') > 0 THEN 'flow' ELSE 'agent' END,
                'createTasks', COALESCE((
                    SELECT jsonb_agg(called.call)
                    FROM jsonb_array_elements(data -> 'runConfig' -> 'createTasks') AS called(call)
                    WHERE NOT (data -> 'runConfig' -> 'mustHandOff') @> jsonb_build_array(called.call)), '[]'::jsonb)))
        WHERE jsonb_typeof(data -> 'runConfig') = 'object'
          AND jsonb_typeof(data -> 'runConfig' -> 'mustHandOff') = 'array'
          AND jsonb_typeof(data -> 'runConfig' -> 'createTasks') = 'array'
          AND status IN ({{OpenStatuses}});
        """;

    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(FlowTasksUp);
        migrationBuilder.Sql(OtherTasksUp);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(TasksDown);
    }
}
